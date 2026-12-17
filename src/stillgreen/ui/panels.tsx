import { useState } from "react";
import { allTerms, askCost, derive, findTerm, leverVisible, riskCost } from "../sim/engine";
import type { BlankId, LeverGroup, PersonId, StationId, Term } from "../sim/types";
import { Avatar, CardView, Cost, KindTag, PanelHead, ResultView, cardTitle, personName } from "./bits";
import { INC, type Game } from "./store";

type P = { g: Game; go: (station: StationId) => void };

// ---------------------------------------------------------------- 1. the wall
export function tileStates(g: Game): { id: string; name: string; word: string; ok: boolean; real: boolean }[] {
  const d = derive(INC, g.s);
  const real = g.s.w.probeReal;
  const signinOk = !real || d.signin >= 90;
  return [
    { id: "wall.reach", name: "Reachability", word: "OK", ok: true, real: false },
    { id: "wall.speed", name: "Page speed", word: "OK", ok: true, real: false },
    { id: "wall.signin", name: "Sign-in probe", word: real ? (signinOk ? "PASSING" : "FAILING") : "OK", ok: signinOk, real },
    { id: "wall.queue", name: "Queue depth", word: "OK", ok: true, real: false },
  ];
}

export function WallPanel({ g }: P) {
  const s = g.s;
  const t = s.w.tickets;
  const total = t.lockout + t.late + t.device + t.household;
  const phone = s.results["wall.phone"];
  return (
    <>
      <PanelHead title="The wall" sub="Four instruments, and the people outside them" />
      <div className="sg-scroll">
        <h3>Tiles</h3>
        <div className="sg-tiles">
          {tileStates(g).map((tile) => {
            const r = s.results[tile.id];
            return (
              <div className={`sg-tile ${tile.ok ? "is-ok" : "is-bad"}`} key={tile.id}>
                <div className="sg-tile-face">
                  <span className="sg-tile-shape" aria-hidden="true">
                    {tile.ok ? "●" : "▲"}
                  </span>
                  <strong>{tile.word}</strong>
                  <span>{tile.name}</span>
                </div>
                {r ? (
                  <p className="sg-tile-def">{r.note}</p>
                ) : (
                  <button className="sg-btn sg-btn-quiet" onClick={() => g.act({ t: "probe", id: tile.id })}>
                    What does it check? <Cost n={1} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <h3>Outside</h3>
        <div className="sg-rail">
          <p className="sg-big">
            {total.toLocaleString("en-US")} <span>support tickets tonight</span>
          </p>
          <p className="sg-muted">A tile checks what it checks. A ticket says what someone felt. Neither is the cause.</p>
          <button className="sg-btn" onClick={() => g.act({ t: "probe", id: "wall.phone" })}>
            Sign in as a household would <Cost n={1} />
          </button>
          {phone && <ResultView r={phone} minute={s.minute} />}
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- 2. records
export function RecordsPanel({ g, go, guided, onDismissGuide }: P & { guided: boolean; onDismissGuide: () => void }) {
  const s = g.s;
  const probes = INC.probes.filter((p) => p.station === "records");
  const groups = [...new Set(probes.map((p) => p.group))];
  const lastId = s.lastResult.records;
  const [group, setGroup] = useState<string>(() => probes.find((p) => p.id === lastId)?.group ?? groups[0]);
  const [shown, setShown] = useState<string | null>(lastId ?? null);
  const current = shown ? s.results[shown] : null;
  return (
    <>
      <PanelHead title="Records" sub="Only what was written down. A question, then a way of looking." />
      {guided && (
        <aside className="sg-first-guide" aria-label="Tutorial">
          <div role="status">
            <strong>{s.results["tickets.reason"] ? "Follow the evidence" : "Your first move"}</strong>
            <p>{s.results["tickets.reason"]
              ? "Look for a pattern in the ticket reasons. Compare what customers reported with what the Sign-in log actually recorded. The table collects your evidence."
              : "In Support tickets, choose Count by reason. It costs one incident minute and shows why customers are asking for help."}</p>
          </div>
          <div className="sg-guide-actions">
            {s.results["tickets.reason"] && <button className="sg-link" onClick={() => go("table")}>Open the evidence table</button>}
            <button className="sg-link" onClick={onDismissGuide}>Dismiss tutorial</button>
          </div>
        </aside>
      )}
      <div className="sg-tabs" role="tablist" aria-label="Sources">
        {groups.map((name) => (
          <button key={name} role="tab" aria-selected={group === name} className={`sg-tab${group === name ? " is-on" : ""}${guided && !s.results["tickets.reason"] && name === "Support tickets" && group !== name ? " sg-guide-target" : ""}`} onClick={() => setGroup(name)}>
            {name}
          </button>
        ))}
      </div>
      <div className="sg-lenses">
        {probes
          .filter((p) => p.group === group)
          .map((p) => (
            <button
              key={p.id}
              className={`sg-btn${shown === p.id ? " is-on" : ""}${guided && p.id === "tickets.reason" && !s.results[p.id] ? " sg-guide-target" : ""}`}
              onClick={() => {
                if (g.act({ t: "probe", id: p.id })) setShown(p.id);
              }}
            >
              {p.label} <Cost n={p.cost} />
            </button>
          ))}
      </div>
      <div className="sg-scroll">
        {current ? <ResultView r={current} minute={s.minute} /> : <p className="sg-empty">Pick a source, then a way of looking at it. Each look costs a minute and shows the shape before the rows.</p>}
        {Object.values(s.results).filter((r) => INC.probes.find((p) => p.id === r.id)?.station === "records").length > 1 && (
          <div className="sg-earlier">
            <h3>Earlier looks</h3>
            {Object.values(s.results)
              .filter((r) => r.id !== shown && INC.probes.find((p) => p.id === r.id)?.station === "records")
              .sort((a, b) => b.minute - a.minute)
              .map((r) => (
                <button key={r.id} className="sg-link" onClick={() => setShown(r.id)}>
                  M+{r.minute} · {r.title}
                </button>
              ))}
          </div>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- 3. the glass (people)
export function VoicesPanel({ g,selected,select }: P & {selected:PersonId|null; select:(id:PersonId)=>void}) {
  const s = g.s;
  const waiting = s.prompts.map((p) => INC.prompts.find((d) => d.id === p.id)!.from);
  const who=selected ?? waiting[0] ?? "noor";
  const person = INC.people.find((p) => p.id === who)!;
  const online = s.online.includes(who);
  const topics = INC.topics.filter((t) => t.person === who && (!t.when || t.when(s)));
  const [count, setCount] = useState<string>("");
  const [data, setData] = useState<string>("");
  const [contained, setContained] = useState<boolean>(false);
  const terms = allTerms(INC, s);
  return (
    <>
      <PanelHead title="The glass" sub="Interview the team" />
      <div className="sg-roster" role="tablist" aria-label="People">
        {INC.people.map((p) => {
          const on = s.online.includes(p.id);
          return (
            <button key={p.id} role="tab" aria-selected={who === p.id} className={`sg-person${who === p.id ? " is-on" : ""}${on ? "" : " is-off"}`} onClick={() => select(p.id)}>
              <Avatar id={p.id} />
              <span>
                <strong>{p.name}</strong>
                <em>{p.role}</em>
              </span>
              <span className="sg-presence">{waiting.includes(p.id) ? "▲ waiting on you" : on ? "● online" : "○ not online"}</span>
            </button>
          );
        })}
      </div>
      <div className="sg-scroll">
        <p className="sg-belief">
          <span>Believes</span> {online ? person.belief(s) : "Not online yet."}
        </p>
        {!online && (
          <button className="sg-btn" onClick={() => g.act({ t: "page", person: who })}>
            Page {person.name.split(" ")[0]} <Cost n={1} />
          </button>
        )}
        {online && (
          <div className="sg-topics">
            {topics.map((t) =>
              s.asked.includes(t.id) ? (
                <div className="sg-exchange" key={t.id}>
                  <p className="sg-q">{t.label}</p>
                  <p className="sg-a">{s.answers[t.id]}</p>
                </div>
              ) : (
                <button key={t.id} className="sg-btn sg-btn-ask" onClick={() => g.act({ t: "ask", id: t.id })}>
                  {t.label} <Cost n={askCost(s, who)} />
                </button>
              ),
            )}
          </div>
        )}
        {who === "ama" && s.flags.includes("handoff") && s.phase === "desk" && (
          <form
            className="sg-handoff"
            onSubmit={(e) => {
              e.preventDefault();
              g.act({ t: "handoff", count: count || null, data: data || null, contained });
            }}
          >
            <h3>Hand off to Ama</h3>
            {s.handoff && (
              <p className="sg-muted">
                Handed off at M+{s.handoff.minute}. You can hand off again with better numbers.
              </p>
            )}
            <label>
              How many accounts
              <select value={count} onChange={(e) => setCount(e.target.value)}>
                <option value="">I do not have a count</option>
                {terms
                  .filter((t) => t.type === "count")
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.text} · {cardTitle(t.card)}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              What kind of data
              <select value={data} onChange={(e) => setData(e.target.value)}>
                <option value="">I do not know yet</option>
                {terms
                  .filter((t) => t.type === "data")
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.text}
                    </option>
                  ))}
              </select>
            </label>
            <label className="sg-check">
              <input type="checkbox" checked={contained} onChange={(e) => setContained(e.target.checked)} /> It has stopped
            </label>
            <button className="sg-btn sg-btn-primary" type="submit">
              Give her the numbers <Cost n={2} />
            </button>
          </form>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- 4. workbench
export function BenchPanel({ g, go }: P) {
  const s = g.s;
  const probes = INC.probes.filter((p) => p.station === "bench");
  const open = s.online.includes("callum");
  const lastId = s.lastResult.bench;
  const [shown, setShown] = useState<string | null>(lastId ?? null);
  const current = shown ? s.results[shown] : null;
  return (
    <>
      <PanelHead title="Workbench" sub="The app servers, read-only. A machine shows state, not intent." />
      {!open ? (
        <div className="sg-scroll">
          <p className="sg-empty">You have no access to the app servers yet. The release engineer grants it when he comes online.</p>
          <button
            className="sg-btn"
            onClick={() => {
              g.act({ t: "page", person: "callum" });
              go("voices");
            }}
          >
            Page Callum Reyes <Cost n={1} />
          </button>
        </div>
      ) : (
        <>
          <div className="sg-lenses">
            {probes.map((p) => (
              <button
                key={p.id}
                className={`sg-btn${shown === p.id ? " is-on" : ""}`}
                onClick={() => {
                  if (g.act({ t: "probe", id: p.id })) setShown(p.id);
                }}
              >
                {p.label} <Cost n={p.cost} />
              </button>
            ))}
          </div>
          <div className="sg-scroll sg-mono-rows">{current ? <ResultView r={current} minute={s.minute} /> : <p className="sg-empty">Four things to read. None of them changes anything.</p>}</div>
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------- 5. the table (board)
function BlankSlot({ g, id, locked }: { g: Game; id: BlankId; locked: boolean }) {
  const s = g.s;
  const def = INC.blanks.find((b) => b.id === id)!;
  const term = findTerm(INC, s, s.blanks[id]);
  const [open, setOpen] = useState(false);
  const options = allTerms(INC, s).filter((t) => t.type === def.type);
  const pick = (t: Term | null) => {
    g.act({ t: "fill", blank: id, term: t ? t.id : null });
    setOpen(false);
  };
  return (
    <div className="sg-frame">
      <p>
        {def.before}{" "}
        <button className={`sg-blank${term ? ` is-${term.kind}` : ""}`} aria-expanded={open} disabled={locked} onClick={() => setOpen(!open)}>
          {term ? term.text : "choose…"}
        </button>{" "}
        {def.after}
        {term && (
          <span className="sg-support">
            {term.kind === "observed" ? "● supported" : term.kind === "reported" ? "◐ hearsay" : "○ unsupported"}
            {term.card ? ` · ${cardTitle(term.card)}` : ""}
          </span>
        )}
      </p>
      {open && (
        <ul className="sg-options">
          {options.length === 0 && <li className="sg-muted">Nothing you hold fits here yet.</li>}
          {options.map((t) => (
            <li key={t.id}>
              <button onClick={() => pick(t)}>
                <KindTag kind={t.kind} /> <span>{t.text}</span>
                <em>{t.card ? cardTitle(t.card) : "your own inference"}</em>
              </button>
            </li>
          ))}
          {term && (
            <li>
              <button onClick={() => pick(null)}>Leave it blank</button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

export function Statement({ g, locked = false }: { g: Game; locked?: boolean }) {
  return (
    <div className="sg-statement">
      {INC.blanks.map((b) => (
        <BlankSlot key={b.id} g={g} id={b.id} locked={locked} />
      ))}
    </div>
  );
}

export function TablePanel({ g }: P) {
  const s = g.s;
  const [tab, setTab] = useState<"file" | "statement">("file");
  const cards = s.cardOrder.map((c) => s.cards[c]);
  const raised = INC.theories.filter((t) => s.theories[t.id].raised !== null);
  const filled = INC.blanks.filter((b) => s.blanks[b.id]).length;
  return (
    <>
      <PanelHead title="The table" sub="What you hold, what you have ruled out, and what you are prepared to say" />
      <div className="sg-tabs" role="tablist">
        <button role="tab" aria-selected={tab === "file"} className={`sg-tab${tab === "file" ? " is-on" : ""}`} onClick={() => setTab("file")}>
          Evidence ({cards.length})
        </button>
        <button role="tab" aria-selected={tab === "statement"} className={`sg-tab${tab === "statement" ? " is-on" : ""}`} onClick={() => setTab("statement")}>
          Statement ({filled} of {INC.blanks.length}) and theories
        </button>
      </div>
      <div className="sg-scroll">
        {tab === "file" &&
          (cards.length === 0 ? (
            <p className="sg-empty">Nothing on the table yet. Cards arrive when you look at something or someone tells you something.</p>
          ) : (
            <div className="sg-cards">
              {cards.map((c) => (
                <CardView key={c.id} card={c} minute={s.minute} />
              ))}
            </div>
          ))}
        {tab === "statement" && (
          <>
            <h3>The statement</h3>
            <p className="sg-muted">Built only from terms on your cards. The table tells you whether a line is supported, never whether it is right.</p>
            <Statement g={g} />
            <h3>Theories in the room</h3>
            {raised.length === 0 && <p className="sg-muted">Nobody has offered one yet.</p>}
            {raised.map((t) => {
              const mine = s.theories[t.id];
              return (
                <div className="sg-theory" key={t.id}>
                  <p>
                    <strong>{t.title}</strong> <em>from {t.by}</em>
                  </p>
                  <label>
                    Ruled out by
                    <select value={mine.card ?? ""} onChange={(e) => g.act({ t: "rule", theory: t.id, card: e.target.value || null })}>
                      <option value="">not ruled out</option>
                      {cards.map((c) => (
                        <option key={c.id} value={c.id}>
                          {cardTitle(c.id)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              );
            })}
          </>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- 6. the panel (switches)
const GROUPS: { id: LeverGroup; name: string }[] = [
  { id: "preserve", name: "Preserve" },
  { id: "contain", name: "Contain" },
  { id: "repair", name: "Repair" },
  { id: "communicate", name: "Communicate" },
  { id: "verify", name: "Verify" },
];

export function LeverPanel({ g, armed, arm }: P & { armed: string | null; arm: (id: string | null) => void }) {
  const s = g.s;
  const visible = INC.levers.filter((l) => leverVisible(l, s));
  const blank = INC.levers.length - visible.length;
  return (
    <>
      <PanelHead title="The panel" sub="The blunt switches are always in reach. The narrow ones are earned." />
      <div className="sg-scroll">
        {GROUPS.map((group) => {
          const levers = visible.filter((l) => l.group === group.id);
          if (levers.length === 0) return null;
          return (
            <section key={group.id}>
              <h3>{group.name}</h3>
              {levers.map((l) => {
                const label = typeof l.label === "function" ? l.label(s) : l.label;
                const on = s.on.includes(l.id);
                const blocked = g.why({ t: "lever", id: l.id });
                const asked = s.risks.includes(l.id);
                const ownerOn = s.online.includes(l.owner);
                const isArmed = armed === l.id;
                return (
                  <article className={`sg-lever${l.blunt ? " is-blunt" : " is-earned"}${on ? " is-engaged" : ""}${isArmed ? " is-armed" : ""}`} key={l.id}>
                    <header>
                      <h4>{label}</h4>
                      <span className="sg-lever-kind">{l.blunt ? "▣ blunt" : `◇ earned: ${l.earnedBy}`}</span>
                      <Cost n={l.cost} />
                    </header>
                    <p>{l.plan}</p>
                    <p className="sg-risk">
                      <span>Risk</span> {l.risk}
                    </p>
                    {asked ? (
                      <p className="sg-risk sg-risk-hidden">
                        <span>{personName(l.owner).split(" ")[0]} says</span> {l.hidden}
                      </p>
                    ) : (
                      <button className="sg-btn sg-btn-quiet" disabled={!ownerOn} onClick={() => g.act({ t: "risk", id: l.id })}>
                        {ownerOn ? `Ask ${personName(l.owner).split(" ")[0]} what it really does` : `${personName(l.owner).split(" ")[0]} is not online`} <Cost n={riskCost(s, l.owner)} />
                      </button>
                    )}
                    <div className="sg-lever-act">
                      {blocked ? (
                        <span className="sg-muted">{blocked}</span>
                      ) : isArmed ? (
                        <>
                          <button
                            className="sg-btn sg-btn-danger"
                            onClick={() => {
                              g.act({ t: "lever", id: l.id });
                              arm(null);
                            }}
                          >
                            {l.toggle ? (on ? "Switch it back" : "Switch it") : "Do it"} now
                          </button>
                          <button className="sg-btn sg-btn-quiet" onClick={() => arm(null)}>
                            Leave it
                          </button>
                        </>
                      ) : (
                        <button className="sg-btn" onClick={() => arm(l.id)}>
                          {l.blunt ? "Lift the guard" : "Reach for it"}
                          {l.toggle && on ? " (it is on)" : ""}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
          );
        })}
        {blank > 0 && (
          <p className="sg-blank-plates">
            {blank} blank {blank === 1 ? "plate" : "plates"} on the panel. Evidence will label them.
          </p>
        )}
      </div>
    </>
  );
}
