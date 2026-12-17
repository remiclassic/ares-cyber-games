import { useEffect, useMemo, useRef, useState } from "react";
import { clockText, replay } from "../sim/engine";
import { harmfulLevers, scoreRun, type Score } from "../sim/scoring";
import type { Action, State } from "../sim/types";
import { KindTag, cardTitle, personName } from "./bits";
import { Statement } from "./panels";
import { INC, loadHistory, type Game, type HistoryEntry } from "./store";

// Briefing, declare, aftermath, debrief and the scored replay.

function useDialogFocus() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, []);
  return ref;
}

export function Briefing({ onStart, onSkip, onResume, onQuick, canResume, roomLoading, onFlat }: {
  onStart: () => void;
  onSkip: () => void;
  onResume: () => void;
  onQuick: () => void;
  canResume: boolean;
  roomLoading: boolean;
  onFlat: () => void;
}) {
  const ref = useDialogFocus();
  return (
    <div className="sg-overlay sg-arrival" ref={ref}>
      <div className="sg-dialog sg-briefing" role="dialog" aria-modal="true" aria-labelledby="sg-brief-title">
        <p className="sg-kicker">Tidewell · 22:10</p>
        <h2 id="sg-brief-title">The Second Step</h2>
        <p>The wall says everything is fine. Customers can’t sign in.</p>
        <ol className="sg-first-steps">
          <li><strong>Investigate.</strong> Open Records and run a support-ticket query. Evidence actions advance the incident clock.</li>
          <li><strong>Contain.</strong> Review your evidence at the table, then use the panel to apply a fix it supports.</li>
          <li><strong>Verify.</strong> Check whether the fix worked, then select Declare resolved to write your debrief.</li>
        </ol>
        <details><summary>Full briefing &amp; controls</summary>
          {INC.briefing.map(p => <p key={p}>{p}</p>)}
          <p>1–6 · Stations　 Esc · Desk　 F · Flat view</p>
        </details>
        <div className="sg-actions">
          <button className="sg-btn sg-btn-short" onClick={onQuick}>
            Quick rounds · Guided start
          </button>
          {canResume && (
            <button className="sg-btn" onClick={onResume}>
              Carry on where you left off
            </button>
          )}
          <button className="sg-btn sg-btn-primary" data-autofocus onClick={onStart}>Guide me</button>
          <button className="sg-btn" onClick={onSkip}>
            Enter the room →
          </button>
        </div>
        {roomLoading && <p className="sg-room-status"><span role="status">Preparing the 3D room…</span> <button className="sg-link" onClick={onFlat}>Use flat view</button></p>}
        <p className="sg-fine">Prototype. Tidewell, its staff and its customers are fictional. Content to be reviewed with incident responders.</p>
      </div>
    </div>
  );
}

export function DeclareDialog({ g, onClose }: { g: Game; onClose: () => void }) {
  const s = g.s;
  const ref = useDialogFocus();
  const [picked, setPicked] = useState<string[]>([]);
  const cards = s.cardOrder.map((c) => s.cards[c]).filter((c) => c.kind === "observed");
  const filled = INC.blanks.filter((b) => s.blanks[b.id]).length;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 3 ? [...p, id] : p));
  return (
    <div className="sg-overlay" ref={ref}>
      <div className="sg-dialog" role="dialog" aria-modal="true" aria-labelledby="sg-declare-title">
        <p className="sg-kicker">M+{s.minute}</p>
        <h2 id="sg-declare-title">Declare it resolved</h2>
        <p>What are you relying on to say it is over? Pick up to three observed cards. The night will be played forward against them.</p>
        <div className="sg-signals">
          {cards.length === 0 && <p className="sg-muted">You hold no observed cards.</p>}
          {cards.map((c) => (
            <label key={c.id} className={`sg-signal${picked.includes(c.id) ? " is-on" : ""}`}>
              <input type="checkbox" checked={picked.includes(c.id)} onChange={() => toggle(c.id)} />
              <span>
                <strong>{cardTitle(c.id)}</strong>
                <em>
                  read at M+{c.minute}: {c.lines[0]}
                </em>
              </span>
            </label>
          ))}
        </div>
        <p className="sg-muted">
          Statement: {filled} of {INC.blanks.length} lines filled. You can still finish it in the debrief, from the cards you already hold.
        </p>
        <div className="sg-actions">
          <button className="sg-btn" data-autofocus onClick={onClose}>
            Not yet
          </button>
          <button
            className="sg-btn sg-btn-danger"
            onClick={() => {
              g.act({ t: "declare", signals: picked });
              onClose();
            }}
          >
            Declare resolved
          </button>
        </div>
      </div>
    </div>
  );
}

export function Aftermath({ s, onNext }: { s: State; onNext: () => void }) {
  const ref = useDialogFocus();
  return (
    <div className="sg-overlay sg-overlay-dawn" ref={ref}>
      <div className="sg-dialog sg-aftermath" role="dialog" aria-modal="true" aria-labelledby="sg-after-title">
        <p className="sg-kicker">{s.ended === "ceiling" ? `M+${s.minute}` : "The next morning"}</p>
        <h2 id="sg-after-title">{s.ended === "ceiling" ? "It got away from you" : "What happened after you stood up"}</h2>
        <ol>
          {s.aftermath.map((line, i) => (
            <li key={line} style={{ animationDelay: `${i * 0.5}s` }}>
              {line}
            </li>
          ))}
        </ol>
        <div className="sg-actions">
          <button className="sg-btn sg-btn-primary" data-autofocus onClick={onNext}>
            Write the debrief
          </button>
        </div>
      </div>
    </div>
  );
}

function leverLabel(id: string, s: State): string {
  const l = INC.levers.find((x) => x.id === id);
  if (!l) return id;
  return typeof l.label === "function" ? l.label(s) : l.label;
}

export function DebriefForm({ g }: { g: Game }) {
  const s = g.s;
  const pulled = [...new Set(s.pulls.map((p) => p.id))].filter((id) => id !== "watch");
  const [worse, setWorse] = useState<string[]>([]);
  const [changes, setChanges] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const names = INC.people.flatMap((p) => p.name.split(" ")).filter((n) => new RegExp(`\\b${n}\\b`, "i").test(note));
  const flip = (list: string[], id: string, max: number) => (list.includes(id) ? list.filter((x) => x !== id) : list.length < max ? [...list, id] : list);
  return (
    <div className="sg-overlay sg-overlay-solid">
      <div className="sg-dialog sg-debrief" role="dialog" aria-modal="true" aria-labelledby="sg-debrief-title">
        <p className="sg-kicker">Blameless debrief</p>
        <h2 id="sg-debrief-title">Say what happened</h2>
        <section>
          <h3>1. The statement</h3>
          <p className="sg-muted">Finish it from the cards you hold. Nothing new can be looked up now.</p>
          <Statement g={g} />
        </section>
        <section>
          <h3>2. What made it worse</h3>
          <p className="sg-muted">Tick anything you did tonight that added harm. Tick nothing if nothing did.</p>
          {pulled.length === 0 && <p className="sg-muted">You pulled no switches.</p>}
          {pulled.map((id) => (
            <label key={id} className="sg-check">
              <input type="checkbox" checked={worse.includes(id)} onChange={() => setWorse(flip(worse, id, 99))} /> {leverLabel(id, s)}
            </label>
          ))}
        </section>
        <section>
          <h3>3. Two changes for next time</h3>
          {INC.changes.map((c) => (
            <label key={c.id} className="sg-check">
              <input type="checkbox" checked={changes.includes(c.id)} onChange={() => setChanges(flip(changes, c.id, 2))} /> {c.text}
            </label>
          ))}
        </section>
        <section>
          <h3>4. Handoff note</h3>
          <label className="sg-label" htmlFor="sg-note">
            Three sentences for the morning shift. Write about systems and decisions.
          </label>
          <textarea id="sg-note" rows={4} value={note} onChange={(e) => setNote(e.target.value)} />
          {names.length > 0 && (
            <p className="sg-nudge">
              ◐ This names {names.join(", ")}. Which system or decision do you mean?
            </p>
          )}
        </section>
        <div className="sg-actions">
          <button className="sg-btn sg-btn-primary" onClick={() => g.act({ t: "debrief", worse, changes, note })}>
            File the debrief
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- charts
const BLUE = "#3987e5";
const AMBER = "#d08a1f";
type Series = { name: string; color: string; dash?: boolean; values: number[] };

function LineChart({ title, series, yMax, suffix, minutes }: { title: string; series: Series[]; yMax: number; suffix: string; minutes: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 520;
  const H = 190;
  const pad = { l: 40, r: 128, t: 12, b: 26 };
  const last = minutes.length - 1;
  const x = (i: number) => pad.l + (last === 0 ? 0 : (i / last) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - v / yMax) * (H - pad.t - pad.b);
  const ticks = [0, yMax / 2, yMax];
  const xTicks = minutes.map((m, i) => ({ m, i })).filter(({ m }) => m % 10 === 0);
  // Keep the end labels apart when two lines finish close together.
  const ends = series.map((sr) => y(sr.values[last]));
  if (series.length === 2 && Math.abs(ends[0] - ends[1]) < 14) {
    const mid = (ends[0] + ends[1]) / 2;
    const up = ends[0] <= ends[1] ? 0 : 1;
    ends[up] = mid - 7;
    ends[1 - up] = mid + 7;
  }
  return (
    <figure className="sg-chart">
      <figcaption>{title}</figcaption>
      <div className="sg-legend">
        {series.map((sr) => (
          <span key={sr.name}>
            <i style={{ background: sr.color }} className={sr.dash ? "is-dash" : ""} /> {sr.name}
          </span>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${title}. ${series.map((sr) => `${sr.name}: from ${sr.values[0]}${suffix} to ${sr.values[last]}${suffix}`).join(". ")}.`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - box.left) / box.width) * W;
          const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * last);
          setHover(Math.max(0, Math.min(last, i)));
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="sg-grid" />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className="sg-axis">
              {t}
              {suffix}
            </text>
          </g>
        ))}
        {xTicks.map(({ m, i }) => (
          <text key={m} x={x(i)} y={H - 8} textAnchor="middle" className="sg-axis">
            M+{m}
          </text>
        ))}
        {series.map((sr, k) => (
          <g key={sr.name}>
            <polyline fill="none" stroke={sr.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={sr.dash ? "5 4" : undefined} points={sr.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
            <circle cx={x(last)} cy={y(sr.values[last])} r={4.5} fill={sr.color} stroke="#0b1626" strokeWidth={2} />
            <text x={x(last) + 10} y={ends[k] + 4} className="sg-endlabel">
              {sr.name.split(":")[0]} {sr.values[last]}
              {suffix}
            </text>
          </g>
        ))}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} className="sg-cross" />
            {series.map((sr) => (
              <circle key={sr.name} cx={x(hover)} cy={y(sr.values[hover])} r={4} fill={sr.color} stroke="#0b1626" strokeWidth={2} />
            ))}
          </g>
        )}
      </svg>
      <p className="sg-tip" aria-hidden="true">
        {hover === null ? "Move over the chart to read a minute." : `M+${minutes[hover]}: ${series.map((sr) => `${sr.name.split(":")[0]} ${sr.values[hover]}${suffix}`).join(" · ")}`}
      </p>
    </figure>
  );
}

function describe(a: Action, s: State): string | null {
  switch (a.t) {
    case "probe":
      return INC.probes.find(p => p.id === a.id)?.label ?? "Checked a record";
    case "ask":
      return INC.topics.find(topic => topic.id === a.id)?.label ?? "Interviewed a colleague";
    case "risk":
      return "Reviewed the risk · " + leverLabel(a.id, s);
    case "rule":
      return "Updated a theory";
    case "fill":
      return "Edited the incident statement";
    case "lever":
      return leverLabel(a.id, s);
    case "handoff":
      return "Handed the numbers to Ama";
    case "declare":
      return "Declared resolved";
    case "reply": {
      const def = INC.prompts.find((p) => p.id === a.prompt);
      const opt = def?.options.find((o) => o.id === a.option);
      return def && opt ? `To ${personName(def.from).split(" ")[0]}: "${opt.label}"` : null;
    }
    case "page":
      return `Paged ${personName(a.person)}`;
    default:
      return null;
  }
}

export function ScoreScreen({ g, onAgain }: { g: Game; onAgain: (sameSeed: boolean) => void }) {
  const s = g.s;
  const score: Score = useMemo(() => scoreRun(INC, s), [s]);
  const history: HistoryEntry[] = useMemo(() => loadHistory(), []);
  const [cursor, setCursor] = useState(0);
  const index = Math.min(cursor, Math.max(0, s.log.length - 2));
  const before = useMemo(() => replay(INC, s.seed, s.log.slice(0, index)), [s, index]);
  const previous = history.find(h => h.seed === s.seed);
  const minutes = s.series.map((p) => p.minute);
  const repointed = s.pulls.find((p) => p.id === "probe")?.minute ?? Infinity;
  const wall = s.series.map((p) => (p.minute >= repointed ? p.signin : 100));
  const real = s.series.map((p) => p.signin);
  const harm = harmfulLevers(s);
  const steps = s.log.map((a, i) => ({ a, i, at: s.logAt[i], text: describe(a, s) })).filter((x) => x.text !== null && x.a.t !== "debrief");
  return (
    <div className="sg-overlay sg-overlay-solid">
      <div className="sg-dialog sg-score" role="dialog" aria-modal="true" aria-labelledby="sg-score-title">
        <p className="sg-kicker">
          Incident 01 · declared at {clockText(INC.startClock, s.declared?.minute ?? s.minute)} (M+{s.declared?.minute ?? s.minute})
        </p>
        <h2 id="sg-score-title" className={`sg-outcome sg-outcome-${score.outcome.id}`}>
          {score.outcome.title}
        </h2>
        <p className="sg-lede">{score.outcome.text}</p>
        <div className="sg-axes">
          {score.axes.map((a,i) => (
            <div className="sg-axis-tile" key={a.id}>
              <span>{a.title}</span>
              <strong>
                {a.points}
                <small> / {a.max}</small>
              </strong>
              <meter min={0} max={a.max} value={a.points} aria-label={a.title} />
              {previous && <small>{a.points - previous.axes[i] > 0 ? "+" : ""}{a.points - previous.axes[i]} vs previous run</small>}
            </div>
          ))}
          <div className="sg-axis-tile is-total">
            <span>Total</span>
            <strong>
              {score.total}
              <small> / 100</small>
            </strong>
          </div>
        </div>

        {steps.length > 0 && <section className="sg-rewind">
          <h3>Replay a decision</h3>
          <label htmlFor="sg-scrub">M+{before.minute} · Before you took action {index + 1} of {steps.length}</label>
          <input disabled={steps.length < 2} id="sg-scrub" type="range" min={0} max={steps.length - 1} value={index} onChange={e => setCursor(Number(e.target.value))} />
          <div aria-live="polite">
            <strong>{describe(s.log[index],s)}</strong>
            <p>{before.cardOrder.length} cards held · {before.pulls.length} switches used · {before.harm.length} harmful effects</p>
          </div>
          <button className="sg-btn sg-btn-primary" onClick={() => g.fork(index)}>Try another choice from M+{before.minute}</button>
        </section>}
        <h3>What the wall said, and what was true</h3>
        <div className="sg-charts">
          <LineChart
            title="Sign-in success"
            suffix="%"
            yMax={100}
            minutes={minutes}
            series={[
              { name: "Wall: the sign-in tile", color: BLUE, dash: true, values: wall },
              { name: "Real: households getting in", color: AMBER, values: real },
            ]}
          />
          <LineChart
            title="Accounts"
            suffix=""
            yMax={200}
            minutes={minutes}
            series={[
              { name: "Reached: signed in to", color: AMBER, values: s.series.map((p) => p.reached) },
              { name: "Taken: data exported", color: BLUE, values: s.series.map((p) => p.exported) },
            ]}
          />
        </div>

        {score.axes.map((a) => (
          <section className="sg-axis-detail" key={a.id}>
            <h3>
              {a.title} <span>{a.points} of {a.max}</span>
            </h3>
            <ul>
              {a.items.map((it) => (
                <li key={it.label} className={it.got >= it.max && it.max > 0 ? "is-full" : it.got <= 0 ? "is-none" : "is-part"}>
                  <span className="sg-item-mark" aria-hidden="true">
                    {it.got >= it.max && it.max > 0 ? "●" : it.got <= 0 ? "○" : "◐"}
                  </span>
                  <div>
                    <strong>{it.label}</strong>
                    <p>{it.why}</p>
                  </div>
                  <span className="sg-item-pts">{it.max > 0 ? `${it.got} / ${it.max}` : it.got}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section className="sg-axis-detail">
          <h3>The statement, checked</h3>
          <ul>
            {INC.blanks.map((b) => {
              const term = s.blanks[b.id] ? s.cardOrder.flatMap((c) => s.cards[c].terms).find((t) => t.id === s.blanks[b.id]) : undefined;
              return (
                <li key={b.id} className="is-plain">
                  <div>
                    <strong>
                      {b.before} … {b.after !== "." ? b.after : ""}
                    </strong>
                    <p>
                      It was: {b.truth}. {term && <KindTag kind={term.kind} />}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="sg-axis-detail">
          <h3>Your night, in order</h3>
          <p className="sg-muted">Pick any moment and play on from just before it. Same night, same seed.</p>
          <ol className="sg-timeline">
            {steps.map(({ a, i, at, text }) => (
              <li key={i} className={a.t === "lever" && harm.includes(a.id) ? "is-harm" : ""}>
                <span className="sg-when">M+{at}</span>
                <span>
                  {text}
                  {a.t === "lever" && harm.includes(a.id) && (
                    <em>
                      {" "}
                      ▲{" "}
                      {s.harm
                        .filter((h) => h.lever === a.id)
                        .map((h) => h.text)
                        .join(" ")}
                    </em>
                  )}
                </span>
                <button className="sg-link" onClick={() => g.fork(i)}>
                  Go back to before this
                </button>
              </li>
            ))}
          </ol>
        </section>

        {history.length > 1 && (
          <section className="sg-axis-detail">
            <h3>Case history</h3>
            <table className="sg-history">
              <thead>
                <tr>
                  <th>Run</th>
                  <th>Outcome</th>
                  <th>Cause</th>
                  <th>Contain</th>
                  <th>Evidence</th>
                  <th>Debrief</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.at}>
                    <td>{new Date(h.at).toLocaleDateString()}</td>
                    <td>{h.outcome}</td>
                    {h.axes.map((n, i) => (
                      <td key={i}>{n}</td>
                    ))}
                    <td>{h.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <div className="sg-actions">
          <button className="sg-btn" onClick={() => onAgain(true)}>
            Same night again
          </button>
          <button className="sg-btn sg-btn-primary" onClick={() => onAgain(false)}>
            A different night
          </button>
        </div>
      </div>
    </div>
  );
}
