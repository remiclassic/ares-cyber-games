import { esc } from "../../ui/dom";
import { onAct, paint, type PuzzleDef } from "../kit";
import { OPS, OP_ORDER, display, generate, hint, isReadable, run, type Level, type OpId } from "./engine";

const ICON = `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="5" y="5" width="38" height="38" rx="9" stroke="currentColor" stroke-width="2.4" opacity=".35"/><rect x="11" y="11" width="26" height="26" rx="6" stroke="currentColor" stroke-width="2.4" opacity=".65"/><rect x="17" y="17" width="14" height="14" rx="3.5" fill="currentColor"/><path d="M34 5h4a5 5 0 0 1 5 5v4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;

const built = (level: Level): string => level.layers.map((id, index) => (index === 0 ? OPS[id].name : `then ${OPS[id].name === "Reversed" ? "reversed" : OPS[id].name}`)).join(", ");

export const peel: PuzzleDef<Level> = {
  id: "peel",
  title: "Peel",
  tagline: "Strip the layers. Read the message.",
  blurb: "A string has been wrapped in encodings to slip past a filter. Recognise each layer and take it off in the right order.",
  skill: "Recognising encodings",
  tint: "#38d6f5",
  icon: ICON,
  counts: { moves: "Steps", misses: "Misfires" },
  idea: [
    { title: "Encoding is not encryption", body: "Base64, hex and URL encoding have no key. Anyone can undo them. Attackers use them to get text past filters and tired eyes, and stack them so one decode is not enough." },
    { title: "Every encoding has a tell", body: "Look at which characters appear and how long the string is. The buttons below each say what theirs is." },
    { title: "Last on, first off", body: "Layers come off in the reverse of the order they went on. If a decode runs without complaint and gives rubbish, a disguise (reversed, or ROT13) is probably sitting on top." },
  ],
  inPractice: "This is what a decoder workbench is for. Encoded commands turn up in process logs, mail rules, macros and query strings, and reading them is often the fastest way to learn what an intruder was doing.",
  generate,
  brief: (level) => `<b>${esc(level.about)}.</b> It has ${level.par === 1 ? "one layer" : `${level.par} layers`} of encoding. Build the recipe that turns it back into readable text.`,
  mount(host, level, ctx) {
    const recipe: OpId[] = [];

    const render = () => {
      const state = run(level.cipher, recipe);
      const stages = state.steps
        .map((step, index) => {
          const text = step.result.ok ? step.result.out : "";
          return `<li class="pl-step"><span class="pl-op">${index + 1}. ${esc(OPS[step.op].label)}</span><code class="${isReadable(text) ? "" : "raw"}">${esc(display(text))}</code></li>`;
        })
        .join("");
      paint(
        host,
        `<div class="pl">
          <ol class="pl-stack" aria-label="Recipe so far">
            <li class="pl-step found"><span class="pl-op">Found</span><code>${esc(level.cipher)}</code></li>
            ${stages}
          </ol>
          <div class="pl-bar">
            <span class="pz-label">${ctx.isSolved() ? "Decoded" : recipe.length ? "Add the next step" : "Choose the first step"}</span>
            <button class="btn ghost" data-act="undo" data-k="undo" ${recipe.length && !ctx.isSolved() ? "" : "disabled"}>Undo last step</button>
          </div>
          <div class="pl-ops" role="group" aria-label="Decoders">
            ${OP_ORDER.map(
              (id) => `<button class="pl-opbtn" data-act="op" data-op="${id}" data-k="op-${id}" ${ctx.isSolved() ? "disabled" : ""}>
                <b>${esc(OPS[id].label)}</b>
                <span>${esc(OPS[id].tell)}</span>
                <code>admin/1 → ${esc(OPS[id].sample)}</code>
              </button>`,
            ).join("")}
          </div>
        </div>`,
      );
    };

    const finish = () => {
      const steps = recipe.map((id) => OPS[id].label).join(" → ");
      ctx.solve({
        headline: steps,
        par: level.par,
        slack: 2,
        lines: [
          `The message: <code>${esc(level.plain)}</code>`,
          `How it was wrapped: ${esc(built(level))}. It comes off in the opposite order.`,
          ...[...new Set(recipe)].map((id) => `<b>${esc(OPS[id].name)}:</b> ${esc(OPS[id].tell)}`),
        ],
      });
    };

    onAct(host, (act, element) => {
      if (ctx.isSolved()) return;
      if (act === "undo") {
        recipe.pop();
        ctx.note(recipe.length ? "Took the last step off." : "Back to the string as it was found.");
      } else if (act === "op") {
        const id = element.dataset.op as OpId;
        const before = run(level.cipher, recipe).out;
        const result = OPS[id].decode(before);
        if (!result.ok) {
          ctx.miss();
          ctx.note(`<b>${esc(OPS[id].label)} cannot read this.</b> ${esc(result.why)}`, "bad");
        } else {
          recipe.push(id);
          ctx.move();
          if (result.out === level.plain) {
            render();
            finish();
            return;
          }
          if (!isReadable(result.out)) ctx.note(`<b>${esc(OPS[id].label)}</b> ran without complaint, but the result is not text (each · is a byte that is not a printable character). When a clean decode gives rubbish, something else had to come off first. Undo, and look again.`, "bad");
          else ctx.note(`<b>${esc(OPS[id].label)}</b> gave printable characters. It is not a message yet: what does this layer look like?`, "info");
        }
      }
      render();
    });

    render();
    return {
      hint() {
        const next = hint(level, recipe);
        ctx.usedHint();
        if (next.kind === "undo") {
          recipe.length = next.keep;
          ctx.note(next.keep === 0 ? "The recipe had left the path, so it is back to the start. Read the string as found before choosing." : `The recipe had left the path after step ${next.keep}, so the later steps are off. Look at what step ${next.keep} gave.`, "hint");
        } else {
          ctx.note(`Next is <b>${esc(OPS[next.op].label)}</b>. ${esc(OPS[next.op].tell)}`, "hint");
        }
        render();
      },
    };
  },
};
