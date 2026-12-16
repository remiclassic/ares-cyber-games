import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { effect, play, setSoundEnabled } from "../../ui/audio";
import type { RoomApi } from "../room/view";
import { roomView } from "../room/view";
import { clockText } from "../sim/engine";
import { scoreRun } from "../sim/scoring";
import type { PersonId, StationId } from "../sim/types";
import { Avatar, STATIONS, personName } from "./bits";
import { Aftermath, Briefing, DebriefForm, DeclareDialog, ScoreScreen } from "./end";
import { BenchPanel, LeverPanel, RecordsPanel, TablePanel, VoicesPanel, WallPanel, tileStates } from "./panels";
import { INC, addHistory, loadSave, newSeed, useGame, type Game } from "./store";

const params = new URLSearchParams(window.location.search);
const embedded = window.parent !== window;
const post = (type: string, payload: unknown) => {
  if (embedded) window.parent.postMessage({ type: `ares:practice:${type}`, activityId: "still-green-01", payload }, "*");
};

function Feed({ g, go }: { g: Game; go: (s: StationId) => void }) {
  const s = g.s;
  const [all, setAll] = useState(false);
  const items = all ? [...s.feed].reverse() : s.feed.slice(-4).reverse();
  return (
    <aside className="sg-feed" aria-label="What is happening">
      {s.prompts.map((open) => {
        const def = INC.prompts.find((p) => p.id === open.id)!;
        return (
          <div className="sg-prompt" key={open.id} role="group" aria-label={`${personName(def.from)} is waiting on you`}>
            <header>
              <Avatar id={def.from} size={30} />
              <strong>{personName(def.from)}</strong>
              <span>▲ waiting · {Math.max(0, open.expires - s.minute)} min</span>
            </header>
            <p>{def.text}</p>
            {def.options.map((o) => (
              <button key={o.id} className="sg-btn sg-btn-reply" onClick={() => g.act({ t: "reply", prompt: open.id, option: o.id })}>
                {o.label}
              </button>
            ))}
          </div>
        );
      })}
      <ol className="sg-feed-list">
        {items.map((f, i) => (
          <li key={`${f.minute}-${i}-${f.text.slice(0, 12)}`} className={`sg-feed-${f.from === "desk" || f.from === "ticket" || f.from === "public" ? f.from : "person"}`}>
            <span className="sg-when">M+{f.minute}</span>
            <span>
              {f.from !== "desk" && (
                <button className="sg-who" onClick={() => (f.from === "ticket" ? go("records") : f.from === "public" ? go("wall") : go("voices"))}>
                  {personName(f.from)}
                </button>
              )}{" "}
              {f.text}
            </span>
          </li>
        ))}
      </ol>
      {s.feed.length > 4 && (
        <button className="sg-link" onClick={() => setAll(!all)}>
          {all ? "Show the latest only" : `Show all ${s.feed.length}`}
        </button>
      )}
    </aside>
  );
}

export function App({ onQuick }: { onQuick: () => void }) {
  const g = useGame(params.get("seed") ?? "tidewell");
  const s = g.s;
  const [mode, setMode] = useState<"room" | "flat">(params.has("flat") ? "flat" : "room");
  const [station, setStation] = useState<StationId | null>(null);
  const [briefing, setBriefing] = useState(true);
  const [declaring, setDeclaring] = useState(false);
  const [seenAftermath, setSeenAftermath] = useState(false);
  const [armed, setArmed] = useState<string | null>(null);
  const [person,setPerson] = useState<PersonId | null>(null);
  const [sound, setSound] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const room = useRef<RoomApi | null>(null);
  const save = useMemo(() => loadSave(), []);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false, []);

  const go = useCallback((id: StationId | null) => {
    effect("glide",id==="voices"?.65:id==="panel"?-.65:0);
    setPerson(null);
    setStation(id);
    setArmed(null);
  }, []);
  const view = useMemo(() => ({ ...roomView(INC, s, armed), interview: station === "voices" ? person : null }), [s, armed, station, person]);
  const shown: StationId | null = mode === "flat" ? station ?? "wall" : station;
  const overlay = briefing || declaring || s.phase !== "desk";

  // ---- the room
  useEffect(() => {
    if (mode !== "room" || !canvasRef.current || !labelsRef.current) return;
    let dead = false;
    import("../room/room")
      .then((m) => (dead ? Promise.reject(new Error("left")) : m.createRoom(canvasRef.current!, labelsRef.current!, { onStation: (id) => go(id as StationId),
        onPerson:(id)=>{go("voices");setPerson(id);effect("radio",.6)}, reducedMotion: reduced, quality: params.get("quality"), levers: INC.levers.length })))
      .then((api) => {
        if (dead) return api.dispose();
        room.current = api;
        api.update(view);
        api.focus(station, true);
      })
      .catch((error) => {
        if (dead) return;
        console.warn("Still Green: 3D room unavailable, using the flat view.", error);
        setMode("flat");
      });
    return () => {
      dead = true;
      room.current?.dispose();
      room.current = null;
    };
    // The room is created once per mode switch; later changes go through update() and focus().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
  useEffect(() => room.current?.update(view), [view]);
  useEffect(() => room.current?.focus(station), [station]);

  // ---- feedback: sound and announcements
  const seen = useRef({ feed: s.feed.length, cards: s.cardOrder.length, harm: s.harm.length });
  useEffect(() => {
    const before = seen.current;
    if (s.feed.length > before.feed) {
      const fresh = s.feed.slice(before.feed);
      const live = document.getElementById("live");
      if (live) live.textContent = fresh.map((f) => `${personName(f.from)}: ${f.text}`).join(" ");
    }
    if (s.harm.length > before.harm) play("setback");
    else if (s.cardOrder.length > before.cards) play("deliver");
    else if (s.feed.length > before.feed) play("click");
    seen.current = { feed: s.feed.length, cards: s.cardOrder.length, harm: s.harm.length };
  }, [s]);
  useEffect(() => setSoundEnabled(sound), [sound]);

  // ---- end of run
  const filed = useRef<string | null>(null);
  useEffect(() => {
    if (s.phase !== "done") {
      filed.current = null;
      return;
    }
    const key = `${s.seed}:${s.log.length}`;
    if (filed.current === key) return;
    filed.current = key;
    const score = scoreRun(INC, s);
    addHistory({ at: new Date().toISOString(), seed: s.seed, outcome: score.outcome.title, total: score.total, axes: score.axes.map((a) => a.points), minute: s.minute });
    post("completed", { seed: s.seed, outcome: score.outcome.id, total: score.total, axes: Object.fromEntries(score.axes.map((a) => [a.id, a.points])), incidentMinutes: s.minute, decisions: s.pulls.map((p) => p.id) });
    play(score.outcome.id === "clean" ? "success" : "click");
  }, [s]);
  useEffect(() => {
    if (s.phase === "desk") setSeenAftermath(false);
    if (s.phase !== "desk") {
      setStation(null);
      setDeclaring(false);
    }
  }, [s.phase]);

  // ---- keys
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (overlay || e.ctrlKey || e.metaKey || e.altKey) return;
      if (el && ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return;
      const hit = STATIONS.find((x) => x.key === e.key);
      if (hit) {
        go(hit.id);
        e.preventDefault();
      } else if (e.key === "Escape" || e.key === "0") go(null);
      else if (e.key === "f" || e.key === "F") setMode((m) => (m === "room" ? "flat" : "room"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [overlay, go]);

  const blast = INC.blast(s);
  const trace = INC.trace(s);
  const paperRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (shown && !overlay) paperRef.current?.querySelector<HTMLElement>("h2")?.focus();
  }, [shown, overlay]);

  const panel = (id: StationId) => {
    const p = { g, go: (x: StationId) => go(x) };
    switch (id) {
      case "wall":
        return <WallPanel {...p} />;
      case "records":
        return <RecordsPanel {...p} />;
      case "voices":
        return <VoicesPanel {...p} selected={person} select={id=>{setPerson(id);effect("radio",.35)}} />;
      case "bench":
        return <BenchPanel {...p} />;
      case "table":
        return <TablePanel {...p} />;
      case "panel":
        return <LeverPanel {...p} armed={armed} arm={id=>{effect("switch",-.55);setArmed(id)}} />;
    }
  };

  return (
    <div className={`sg sg-${mode}${shown ? " has-paper" : ""}${view.dawn ? " is-dawn" : ""}`}>
      {mode === "room" && <canvas ref={canvasRef} className="sg-canvas" aria-hidden="true" />}
      {mode === "room" && <div ref={labelsRef} className="sg-labels" aria-hidden="true" />}

      <header className="sg-top">
        <div className="sg-brand">
          <p>
            <b>Project Ares</b> / Incident room
          </p>
          <h1>Still Green</h1>
        </div>
        <div className="sg-gauges" role="status" aria-label="Incident status">
          <div className="sg-gauge">
            <span>Clock</span>
            <strong>
              {clockText(INC.startClock, s.minute)} <small>M+{s.minute}</small>
            </strong>
          </div>
          <div className="sg-gauge">
            <span>Accounts reached</span>
            <strong>{blast ? (blast.lo === blast.hi ? blast.lo : `${blast.lo} to ${blast.hi}`) : "Not known"}</strong>
            <em>{blast ? blast.note : "Nothing you hold counts them."}</em>
          </div>
          <div className={`sg-gauge sg-trace-${trace.tone}`}>
            <span>Request trace</span>
            <strong>
              {trace.tone === "safe" ? "● " : trace.tone === "lost" ? "✕ " : trace.tone === "risk" ? "▲ " : "○ "}
              {trace.text}
            </strong>
          </div>
        </div>
        <div className="sg-tools">
          <button className="sg-btn sg-btn-quiet" aria-pressed={mode === "flat"} onClick={() => setMode(mode === "room" ? "flat" : "room")}>
            {mode === "room" ? "Flat view" : "Room view"} <kbd>F</kbd>
          </button>
          <button className="sg-btn sg-btn-quiet" aria-pressed={sound} onClick={() => setSound(!sound)}>
            Sound {sound ? "on" : "off"}
          </button>
          <button className="sg-btn sg-btn-declare" disabled={s.phase !== "desk"} onClick={() => setDeclaring(true)}>
            Declare resolved
          </button>
        </div>
      </header>

      <div className="sg-left">
        {mode === "flat" && (
          <div className="sg-flatwall" aria-label="The wall, at a glance">
            {tileStates(g).map((t) => (
              <div key={t.id} className={`sg-mini ${t.ok ? "is-ok" : "is-bad"}`}>
                <span aria-hidden="true">{t.ok ? "●" : "▲"}</span> {t.name} <strong>{t.word}</strong>
              </div>
            ))}
          </div>
        )}
        <nav className="sg-nav" aria-label="Stations">
          {mode === "room" && (
            <button className={`sg-station${station === null ? " is-on" : ""}`} onClick={() => go(null)}>
              <kbd>Esc</kbd>
              <span>
                <strong>Your desk</strong>
              </span>
            </button>
          )}
          {STATIONS.map((st) => {
            const waiting = st.id === "voices" && s.prompts.length > 0;
            return (
              <button key={st.id} className={`sg-station${shown === st.id ? " is-on" : ""}${waiting ? " is-waiting" : ""}`} aria-current={shown === st.id} onClick={() => go(st.id)}>
                <kbd>{st.key}</kbd>
                <span>
                  <strong>{st.name}</strong>
                  {mode === "flat" && <em>{st.sub}</em>}
                </span>
                {waiting && <span className="sg-dot">▲</span>}
              </button>
            );
          })}
        </nav>
        <Feed g={g} go={(x) => go(x)} />
      </div>

      {shown && (
        <section className="sg-paper" ref={paperRef} aria-label={STATIONS.find((x) => x.id === shown)!.name} key={shown}>
          {panel(shown)}
        </section>
      )}

      {briefing && (
        <Briefing
          canResume={!!save && s.log.length === 0}
          onQuick={onQuick}
          onStart={() => {
            setBriefing(false);
            post("started", { seed: s.seed });
          }}
          onResume={() => {
            if (save) g.resume(save);
            setBriefing(false);
          }}
        />
      )}
      {declaring && s.phase === "desk" && <DeclareDialog g={g} onClose={() => setDeclaring(false)} />}
      {s.phase === "ended" && !seenAftermath && <Aftermath s={s} onNext={() => setSeenAftermath(true)} />}
      {s.phase === "ended" && seenAftermath && <DebriefForm g={g} />}
      {s.phase === "done" && <ScoreScreen g={g} onAgain={(same) => g.restart(same ? s.seed : newSeed())} />}
    </div>
  );
}
