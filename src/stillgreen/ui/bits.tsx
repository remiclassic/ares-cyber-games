import type { ReactNode } from "react";
import type { Bar, Card, Kind, PersonId, Result, Speaker } from "../sim/types";
import { INC } from "./store";

// Small shared pieces of the paper UI. Shape and word always back up colour.

export const KIND: Record<Kind, { word: string; mark: string; hint: string }> = {
  observed: { word: "Observed", mark: "●", hint: "Read directly from a system." },
  reported: { word: "Reported", mark: "◐", hint: "Someone told you. Nobody has checked it." },
  inferred: { word: "Inferred", mark: "○", hint: "A conclusion. Nothing you hold shows it directly." },
};

export const STATIONS = [
  { id: "wall", key: "1", name: "The wall", sub: "What users see, and what the tiles say" },
  { id: "records", key: "2", name: "Records", sub: "Logs, tickets, release notes" },
  { id: "voices", key: "3", name: "The glass", sub: "People, and what they believe" },
  { id: "bench", key: "4", name: "Workbench", sub: "The app servers, read-only" },
  { id: "table", key: "5", name: "The table", sub: "Evidence, theories, the statement" },
  { id: "panel", key: "6", name: "The panel", sub: "Switches, and what they risk" },
] as const;

export function personName(id: Speaker): string {
  if (id === "desk") return "Desk";
  if (id === "ticket") return "Support queue";
  if (id === "public") return "Public";
  return INC.people.find((p) => p.id === id)?.name ?? id;
}

export function cardTitle(id: string): string {
  return INC.cards.find((c) => c.id === id)?.title ?? id;
}

export function KindTag({ kind }: { kind: Kind }) {
  const k = KIND[kind];
  return (
    <span className={`sg-kind sg-kind-${kind}`} title={k.hint}>
      <span aria-hidden="true">{k.mark}</span> {k.word}
    </span>
  );
}

export function Cost({ n }: { n: number }) {
  return <span className="sg-cost">{n === 0 ? "free" : `${n} min`}</span>;
}

export function Avatar({ id, size = 36 }: { id: PersonId; size?: number }) {
  const p = INC.people.find((x) => x.id === id)!;
  const initials = p.name
    .split(" ")
    .map((w) => w[0])
    .join("");
  return (
    <span className={`sg-avatar sg-avatar-${id}`} style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">
      {initials}
    </span>
  );
}

// Horizontal bars with every value written out: the list doubles as the table view.
export function Bars({ bars, unit }: { bars: Bar[]; unit?: string }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <div className="sg-bars" role="table" aria-label={unit ? `Values in ${unit}` : "Values"}>
      {bars.map((b) => (
        <div className={`sg-bar${b.mark ? " is-mark" : ""}`} role="row" key={b.label}>
          <span className="sg-bar-label" role="cell">
            {b.mark && (
              <span className="sg-bar-flag" aria-label="stands out">
                ◆
              </span>
            )}
            {b.label}
          </span>
          <span className="sg-bar-track" aria-hidden="true">
            <span className="sg-bar-fill" style={{ width: `${b.value === 0 ? 0 : Math.max(1.2, (b.value / max) * 100)}%` }} />
          </span>
          <span className="sg-bar-value" role="cell">
            {b.value.toLocaleString("en-US")}
          </span>
        </div>
      ))}
      {unit && <p className="sg-bars-unit">{unit}</p>}
    </div>
  );
}

export function ResultView({ r, minute }: { r: Result; minute: number }) {
  return (
    <article className="sg-result" aria-live="polite">
      <header>
        <h4>{r.title}</h4>
        <span className="sg-asof">
          as of M+{r.minute}
          {minute > r.minute ? ` · ${minute - r.minute} min ago` : ""}
        </span>
      </header>
      {r.diff && (
        <table className="sg-diff">
          <thead>
            <tr>
              <th>Setting</th>
              <th>v4.11</th>
              <th>v4.12</th>
            </tr>
          </thead>
          <tbody>
            {r.diff.map((d) => (
              <tr key={d.key}>
                <td>{d.key}</td>
                <td className="was">{d.before}</td>
                <td className="now">
                  {d.after} {d.note && <em>{d.note}</em>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {r.bars && <Bars bars={r.bars} unit={r.unit} />}
      {r.rows && (
        <ul className="sg-rows">
          {r.rows.map((row) => (
            <li key={row}>{row}</li>
          ))}
        </ul>
      )}
      <p className="sg-note">{r.note}</p>
      {r.cards.length > 0 && (
        <p className="sg-gained">
          <span aria-hidden="true">＋</span> On the table: {r.cards.map((c) => cardTitle(c)).join(" · ")}
        </p>
      )}
    </article>
  );
}

export function CardView({ card, minute, children }: { card: Card; minute: number; children?: ReactNode }) {
  const def = INC.cards.find((c) => c.id === card.id)!;
  return (
    <article className={`sg-card sg-card-${card.kind}`}>
      <header>
        <KindTag kind={card.kind} />
        <h4>{def.title}</h4>
        <span className="sg-asof">
          M+{card.minute}
          {minute - card.minute >= 5 && card.lines.some((line) => /as of M\+/.test(line)) ? ` · ${minute - card.minute} min old` : ""}
        </span>
      </header>
      <ul>
        {card.lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <p className="sg-proves">{def.proves}</p>
      <p className="sg-source">{def.source}</p>
      {children}
    </article>
  );
}

export function PanelHead({ title, sub, children }: { title: string; sub: string; children?: ReactNode }) {
  return (
    <header className="sg-paper-head">
      <div>
        <h2>{title}</h2>
        <p>{sub}</p>
      </div>
      {children}
    </header>
  );
}
