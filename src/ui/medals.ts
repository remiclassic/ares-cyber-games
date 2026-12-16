import { esc } from "./dom";

type Goal = readonly [name: string, objective: string, earned: boolean];

// Save only the high score and medal names on this device, separate from the course result.
export function medals(game: string, total: number, goals: Goal[]): string {
  const key = "ares:medals:" + game;
  const awards = goals.filter(g => g[2]).map(g => g[0]);
  let best = total;
  let prior: string[] = [];
  let saved = false;
  try {
    const last = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Number.isFinite(last?.best)) best = Math.max(total,last.best);
    prior = goals.map(g => g[0]).filter(name => last?.awards?.includes(name));
    localStorage.setItem(key, JSON.stringify({ best, awards: [...new Set([...prior,...awards])] }));
    saved = true;
  } catch { /* Storage is optional. */ }
  return `<section class="ares-medals">
    <h3>Replay goals · ${awards.length}/${goals.length} this run${saved ? " · Personal best " + best + "/100" : ""}</h3>
    <div>${goals.map(([name,objective,earned]) => `<article class="${earned ? "won" : ""}">
      <svg viewBox="0 0 50 60" aria-hidden="true"><path d="M3 0H19L34 29H18Z M31 0H47L32 29H16Z" fill="#468ad4"/><circle cx="25" cy="35" r="21" fill="#102449" stroke="currentColor" stroke-width="3"/><path d="M25 19L30 29 41 31 33 39 35 50 25 44 15 50 17 39 9 31 20 29Z" fill="currentColor"/></svg>
      <div><b>${esc(name)}</b><small>${earned ? prior.includes(name) ? "Earned again" : "Earned" : prior.includes(name) ? "Earned previously" : "Challenge"}</small>
      <p>${esc(objective)}</p></div></article>`).join("")}</div></section>`;
}
