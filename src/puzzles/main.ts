import "../ui/practice.css";
import "./style.css";
import { $, esc } from "../ui/dom";
import { carve } from "./carve/ui";
import { chokepoint } from "./chokepoint/ui";
import { DIFFICULTIES, dailyDifficulty, dailySeed, dateKey, formatTime, ladderSeed, stars, type Difficulty, type Recap, type Stats } from "./core";
import { crib } from "./crib/ui";
import type { Board, PuzzleDef, Tone } from "./kit";
import { octal } from "./octal/ui";
import { peel } from "./peel/ui";
import { trustline } from "./trustline/ui";

// The puzzle page: a hub of six puzzles, and one player that runs any of them. Each puzzle has
// a ladder of five fixed levels, a daily puzzle seeded by the date, and endless practice.
// Everything is in the URL (?p=peel&l=3), so a level can be linked to and reloaded.

const PUZZLES: readonly PuzzleDef[] = [peel, carve, octal, chokepoint, trustline, crib];

type Mode = Readonly<{ kind: "ladder"; difficulty: Difficulty }> | Readonly<{ kind: "daily" }> | Readonly<{ kind: "practice"; difficulty: Difficulty; seed: string }>;
type Result = { stars: number; seconds: number };
type Save = Record<string, { ladder: Record<string, Result>; daily: Record<string, Result> }>;

const SAVE_KEY = "ares-puzzles:v1";
const today = dateKey(new Date());
const params = new URLSearchParams(location.search);
const embedded = window.parent !== window;

function load(): Save {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Save;
  } catch {
    return {};
  }
}

function record(save: Save, id: string): Save[string] {
  return (save[id] ??= { ladder: {}, daily: {} });
}

function keep(id: string, mode: Mode, result: Result): void {
  if (mode.kind === "practice") return;
  const save = load();
  const book = mode.kind === "ladder" ? record(save, id).ladder : record(save, id).daily;
  const key = mode.kind === "ladder" ? String(mode.difficulty) : today;
  const old = book[key];
  if (!old || result.stars > old.stars || (result.stars === old.stars && result.seconds < old.seconds)) book[key] = result;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Progress is a convenience; the puzzle still works without storage.
  }
}

// Days in a row, ending today or yesterday, on which at least one daily puzzle was solved.
function streak(save: Save): number {
  const days = new Set(Object.values(save).flatMap((entry) => Object.keys(entry.daily ?? {})));
  let count = 0;
  const cursor = new Date();
  if (!days.has(dateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (days.has(dateKey(cursor))) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

const starText = (count: number): string => `<span class="pz-stars" aria-label="${count} of 3 stars">${"★".repeat(count)}<i>${"★".repeat(3 - count)}</i></span>`;
const link = (id: string, level: string | number, extra = ""): string => `puzzles.html?p=${id}&l=${level}${extra}`;
const randomSeed = (): string => Math.random().toString(36).slice(2, 8);

// ---------- hub ----------
function renderHub(): void {
  const save = load();
  const run = streak(save);
  const solvedToday = PUZZLES.filter((puzzle) => save[puzzle.id]?.daily?.[today]).length;
  const prettyDate = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  document.title = "Cyber puzzles · Project Ares";
  $("#app").innerHTML = `
    <main class="pz-hub">
      <header class="pz-hubhead">
        <p class="kicker">Project Ares / Puzzles</p>
        <h1>Cyber puzzles</h1>
        <p class="pz-lead">Six short logic puzzles. Each one teaches a single idea from security work in three lines, then makes you use it until it sticks. A few minutes each, a fresh one every day.</p>
        <div class="pz-chips">
          <span><b>${esc(prettyDate)}</b></span>
          <span>Today's puzzles solved <b>${solvedToday}/${PUZZLES.length}</b></span>
          <span>Daily streak <b>${run} day${run === 1 ? "" : "s"}</b></span>
        </div>
      </header>
      <section class="pz-grid" aria-label="Puzzles">
        ${PUZZLES.map((puzzle) => {
          const book = save[puzzle.id] ?? { ladder: {}, daily: {} };
          const done = DIFFICULTIES.filter((level) => book.ladder[level]).length;
          const next = DIFFICULTIES.find((level) => !book.ladder[level]);
          const daily = book.daily[today];
          const main = next ? { href: link(puzzle.id, next), label: done ? `Continue · Level ${next}` : "Solve" } : daily ? { href: link(puzzle.id, "practice"), label: "Practice" } : { href: link(puzzle.id, "daily"), label: "Solve today's" };
          return `<article class="pz-card" style="--tint: ${puzzle.tint}">
            <a class="pz-cardtop" href="${main.href}" tabindex="-1" aria-hidden="true"><span class="pz-icon">${puzzle.icon}</span><h2>${esc(puzzle.title)}</h2><p>${esc(puzzle.skill)}</p></a>
            <div class="pz-cardbody">
              <p>${esc(puzzle.blurb)}</p>
              <div class="pz-progress">
                <span class="pz-pips" aria-label="${done} of 5 levels solved">${DIFFICULTIES.map((level) => `<i class="${book.ladder[level] ? `s${book.ladder[level].stars}` : ""}"></i>`).join("")}</span>
                <span>${done}/5 levels</span>
                <span class="${daily ? "ok" : ""}">${daily ? `Today ${starText(daily.stars)}` : "Today's is waiting"}</span>
              </div>
              <div class="plays">
                <a class="btn primary" href="${main.href}" aria-label="${esc(main.label)}: ${esc(puzzle.title)}">${esc(main.label)}</a>
                ${next ? `<a class="btn" href="${link(puzzle.id, "daily")}" aria-label="Today's ${esc(puzzle.title)} puzzle">Today's</a>` : ""}
              </div>
            </div>
          </article>`;
        }).join("")}
      </section>
      <section class="pz-how">
        <div><b>Learn</b><span>Every puzzle opens with the idea in three short rules. No lecture, no video.</span></div>
        <div><b>Use it</b><span>Then the rules are the only way through. Wrong moves explain themselves in the puzzle's own terms.</span></div>
        <div><b>Keep it</b><span>Five levels add one twist at a time. After that, a new puzzle every day, the same for everyone.</span></div>
      </section>
      <p class="fineprint"><a href="index.html">← Ares playtest hub</a> · Prototype · Every name, address and company here is fictional · Content to be reviewed with SMEs</p>
    </main>`;
}

// ---------- player ----------
function modeFrom(): Mode {
  const raw = params.get("l") ?? "1";
  if (raw === "daily") return { kind: "daily" };
  if (raw === "practice") {
    const wanted = Number(params.get("d") ?? 3);
    const difficulty = (DIFFICULTIES.includes(wanted as Difficulty) ? wanted : 3) as Difficulty;
    return { kind: "practice", difficulty, seed: params.get("seed") || randomSeed() };
  }
  const wanted = Number(raw);
  return { kind: "ladder", difficulty: (DIFFICULTIES.includes(wanted as Difficulty) ? wanted : 1) as Difficulty };
}

function renderPlayer(puzzle: PuzzleDef): void {
  const mode = modeFrom();
  const difficulty = mode.kind === "daily" ? dailyDifficulty(today) : mode.difficulty;
  const seed = mode.kind === "ladder" ? ladderSeed(puzzle.id, mode.difficulty) : mode.kind === "daily" ? dailySeed(puzzle.id, today) : mode.seed;
  const level = puzzle.generate(difficulty, seed);
  const save = load();
  const book = save[puzzle.id] ?? { ladder: {}, daily: {} };
  const modeLabel = mode.kind === "ladder" ? `Level ${mode.difficulty}` : mode.kind === "daily" ? "Today's puzzle" : `Practice · difficulty ${mode.difficulty}`;
  const activityId = `ares-puzzles/${puzzle.id}/${mode.kind === "ladder" ? `level-${mode.difficulty}` : mode.kind}/v0.1`;
  const post = (type: string, payload: unknown) => {
    if (embedded) window.parent.postMessage({ type: `ares:practice:${type}`, activityId, payload }, "*");
  };
  document.title = `${puzzle.title} · ${modeLabel} · Cyber puzzles`;

  const firstVisit = Object.keys(book.ladder).length === 0;
  const wide = window.matchMedia?.("(min-width: 1000px)").matches ?? true;
  $("#app").innerHTML = `
    <main class="pz-play" style="--tint: ${puzzle.tint}">
      <header class="pz-head">
        <a class="pz-back" href="puzzles.html">← All puzzles</a>
        <div class="pz-title"><span class="pz-icon">${puzzle.icon}</span><div><h1>${esc(puzzle.title)}</h1><p>${esc(puzzle.tagline)}</p></div></div>
        <nav class="pz-tabs" aria-label="Levels">
          ${DIFFICULTIES.map((entry) => `<a href="${link(puzzle.id, entry)}" class="${mode.kind === "ladder" && mode.difficulty === entry ? "on" : ""}" ${mode.kind === "ladder" && mode.difficulty === entry ? 'aria-current="page"' : ""} aria-label="Level ${entry}${book.ladder[entry] ? `, solved, ${book.ladder[entry].stars} stars` : ""}"><b>${entry}</b>${book.ladder[entry] ? starText(book.ladder[entry].stars) : `<span class="pz-stars"><i>★★★</i></span>`}</a>`).join("")}
          <a href="${link(puzzle.id, "daily")}" class="wide ${mode.kind === "daily" ? "on" : ""}" ${mode.kind === "daily" ? 'aria-current="page"' : ""}><b>Today</b>${book.daily[today] ? starText(book.daily[today].stars) : `<span class="pz-stars"><i>★★★</i></span>`}</a>
          <a href="${link(puzzle.id, "practice")}" class="wide ${mode.kind === "practice" ? "on" : ""}" ${mode.kind === "practice" ? 'aria-current="page"' : ""}><b>Practice</b><span class="pz-stars"><i>endless</i></span></a>
        </nav>
      </header>
      <div class="pz-cols">
        <aside class="pz-side">
          <details class="pz-idea" ${wide || firstVisit ? "open" : ""}>
            <summary><h2>The idea</h2><span>${esc(puzzle.skill)}</span></summary>
            <ol>${puzzle.idea.map((idea) => `<li><b>${esc(idea.title)}</b><span>${idea.body}</span></li>`).join("")}</ol>
          </details>
        </aside>
        <section class="pz-main" aria-label="${esc(puzzle.title)}, ${esc(modeLabel)}">
          <div class="pz-brief"><p class="kicker">${esc(modeLabel)}</p><p>${puzzle.brief(level)}</p></div>
          ${
            mode.kind === "practice"
              ? `<div class="pz-practice"><span class="pz-label">Difficulty</span>${DIFFICULTIES.map((entry) => `<a class="btn ${entry === mode.difficulty ? "on" : ""}" href="${link(puzzle.id, "practice", `&d=${entry}`)}" ${entry === mode.difficulty ? 'aria-current="true"' : ""}>${entry}</a>`).join("")}<a class="btn" href="${link(puzzle.id, "practice", `&d=${mode.difficulty}`)}">New puzzle</a></div>`
              : ""
          }
          <div class="pz-meter">
            <div class="pz-counts" id="pz-counts"></div>
            <div class="pz-tools"><button class="btn" id="pz-hint">Hint</button><button class="btn ghost" id="pz-reset">Start over</button></div>
          </div>
          <div id="pz-board"></div>
          <div id="pz-note" class="pz-note" role="status" aria-live="polite"></div>
          <section id="pz-result" class="pz-result" hidden tabindex="-1"></section>
        </section>
      </div>
      <p class="fineprint">Prototype · Fictional names, addresses and companies · Content to be reviewed with SMEs</p>
    </main>`;

  let stats: Stats;
  let board: Board;
  let solved = false;
  let started = performance.now();
  let frozen: number | null = null;
  const seconds = () => Math.floor(((frozen ?? performance.now()) - started) / 1000);

  const counts = () => {
    const parts = [`<span>Time <b>${formatTime(seconds())}</b></span>`];
    if (puzzle.counts.moves) parts.push(`<span>${esc(puzzle.counts.moves)} <b>${stats.moves}</b></span>`);
    if (puzzle.counts.misses) parts.push(`<span>${esc(puzzle.counts.misses)} <b>${stats.misses}</b></span>`);
    parts.push(`<span>Hints <b>${stats.hints}</b></span>`);
    $("#pz-counts").innerHTML = parts.join("");
  };

  const note = (html: string, tone: Tone = "info") => {
    const box = $("#pz-note");
    box.className = `pz-note ${tone} ${html ? "show" : ""}`;
    box.innerHTML = html;
  };

  const finish = (recap: Recap) => {
    solved = true;
    frozen = performance.now();
    const earned = stars(stats, recap.par, recap.slack);
    const result = { stars: earned, seconds: seconds() };
    keep(puzzle.id, mode, result);
    post("completed", { activityId, completed: true, completedAt: new Date().toISOString(), durationSeconds: result.seconds, seed, difficulty, score: { stars: earned, ...stats, par: recap.par ?? null } });
    counts();
    note("");
    ($("#pz-hint") as HTMLButtonElement).disabled = true;
    const why: string[] = [];
    if (stats.hints) why.push(`${stats.hints} hint${stats.hints === 1 ? "" : "s"}`);
    if (stats.misses && puzzle.counts.misses) why.push(`${stats.misses} ${puzzle.counts.misses.toLowerCase()}`);
    if (recap.par !== undefined && stats.moves > recap.par + (recap.slack ?? 0)) why.push(`${stats.moves} ${(puzzle.counts.moves ?? "moves").toLowerCase()} where ${recap.par} would do`);
    const nextLevel = mode.kind === "ladder" && mode.difficulty < 5 ? ((mode.difficulty + 1) as Difficulty) : null;
    const dailyDone = load()[puzzle.id]?.daily?.[today];
    const actions = [
      nextLevel ? `<a class="btn primary" href="${link(puzzle.id, nextLevel)}">Next: Level ${nextLevel}</a>` : "",
      !nextLevel && mode.kind !== "daily" && !dailyDone ? `<a class="btn primary" href="${link(puzzle.id, "daily")}">Today's puzzle</a>` : "",
      mode.kind === "practice" ? `<a class="btn ${dailyDone ? "primary" : ""}" href="${link(puzzle.id, "practice", `&d=${mode.difficulty}`)}">Another one</a>` : mode.kind === "daily" || !nextLevel ? `<a class="btn ${mode.kind === "daily" || dailyDone ? "primary" : ""}" href="${link(puzzle.id, "practice", `&d=${difficulty}`)}">Keep practising</a>` : "",
      earned < 3 ? `<button class="btn" id="pz-again">Try for three stars</button>` : "",
      `<a class="btn ghost" href="puzzles.html">All puzzles</a>`,
    ];
    const result$ = $("#pz-result");
    result$.hidden = false;
    result$.innerHTML = `
      <p class="kicker">Solved · ${esc(modeLabel)} · ${formatTime(result.seconds)}</p>
      <h2>${starText(earned)} ${esc(recap.headline)}</h2>
      ${earned < 3 ? `<p class="pz-why">Three stars is a clean solve. This one had ${esc(why.join(", ") || "a slip")}.</p>` : `<p class="pz-why">A clean solve: no hints, no slips.</p>`}
      <ul class="pz-recap">${recap.lines.map((line) => `<li>${line}</li>`).join("")}</ul>
      <p class="pz-real"><b>Where this turns up.</b> ${puzzle.inPractice}</p>
      <div class="plays">${actions.join("")}</div>`;
    result$.querySelector("#pz-again")?.addEventListener("click", start);
    result$.scrollIntoView({ block: "nearest", behavior: document.documentElement.classList.contains("reduce-motion") ? "auto" : "smooth" });
    result$.focus({ preventScroll: true });
  };

  function start(): void {
    stats = { moves: 0, misses: 0, hints: 0 };
    solved = false;
    frozen = null;
    started = performance.now();
    $("#pz-result").hidden = true;
    ($("#pz-hint") as HTMLButtonElement).disabled = false;
    note("");
    // A fresh host each time, so listeners from the last attempt go with it.
    const host = document.createElement("div");
    host.className = `pz-board pz-${puzzle.id}`;
    $("#pz-board").replaceChildren(host);
    board = puzzle.mount(host, level, {
      stats,
      isSolved: () => solved,
      move: (count = 1) => {
        stats.moves += count;
        counts();
      },
      miss: () => {
        stats.misses += 1;
        counts();
      },
      usedHint: () => {
        stats.hints += 1;
        counts();
      },
      note,
      solve: finish,
    });
    counts();
    post("started", { seed, difficulty });
  }

  $("#pz-hint").addEventListener("click", () => !solved && board.hint());
  $("#pz-reset").addEventListener("click", start);
  window.setInterval(() => !solved && counts(), 1000);
  start();
}

const chosen = PUZZLES.find((puzzle) => puzzle.id === params.get("p"));
if (chosen) renderPlayer(chosen);
else renderHub();
