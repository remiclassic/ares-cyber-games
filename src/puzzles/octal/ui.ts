import { esc } from "../../ui/dom";
import { onAct, paint, type PuzzleDef } from "../kit";
import { CLASSES, CLASS_NAME, RIGHTS, audit, bit, generate, has, hint, octal as asOctal, solved, symbolic, target, type Cls, type FileSpec, type Finding, type Level } from "./engine";

const ICON = `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><g fill="currentColor"><rect x="5" y="5" width="10" height="10" rx="2.5"/><rect x="19" y="5" width="10" height="10" rx="2.5"/><rect x="33" y="5" width="10" height="10" rx="2.5" opacity=".28"/><rect x="5" y="19" width="10" height="10" rx="2.5"/><rect x="19" y="19" width="10" height="10" rx="2.5" opacity=".28"/><rect x="33" y="19" width="10" height="10" rx="2.5" opacity=".28"/><rect x="5" y="33" width="10" height="10" rx="2.5" opacity=".28"/><rect x="19" y="33" width="10" height="10" rx="2.5" opacity=".28"/><rect x="33" y="33" width="10" height="10" rx="2.5" opacity=".28"/></g></svg>`;

const RIGHT_WORD = { r: "read", w: "write", x: "execute" } as const;

function people(file: FileSpec): string {
  return file.people
    .filter((person) => !person.everyoneElse)
    .map((person) => {
      const facts = [person.name === file.owner ? "owns it" : "", ...person.groups.filter((group) => group !== person.name).map((group) => `in group ${group}`)].filter(Boolean);
      return `<b>${esc(person.name)}</b> ${esc(facts.join(", ") || "in no group here")}`;
    })
    .join(" · ");
}

export const octal: PuzzleDef<Level> = {
  id: "octal",
  title: "Octal",
  tagline: "Enough to work. Nothing more.",
  blurb: "Nine switches per file: read, write and execute for the owner, the group and everyone else. Set them so each person can do their job and no one can do more.",
  skill: "File permissions",
  tint: "#3ddc84",
  icon: ICON,
  counts: { misses: "Failed checks" },
  idea: [
    { title: "Three people, three rights", body: "Every file has an owner and a group. Each of owner, group and others gets its own r, w and x. As a number, r is 4, w is 2, x is 1: <code>rw-r-----</code> is 640." },
    { title: "Only one set applies to you", body: "The system asks: are you the owner? If so, the owner bits decide, and it stops. If not, are you in the group? Then the group bits decide. Otherwise, others. It never adds them together." },
    { title: "Folders read differently", body: "On a folder, r lists the names, x lets you pass through to what is inside, and w (with x) creates and deletes. Deleting a file is a write to its folder." },
  ],
  inPractice: "A world-readable key, a script the wrong group can edit, a log folder its subjects can empty: file modes are behind a large share of real privilege escalation, and <code>ls -l</code> is how you find them.",
  generate,
  brief: (level) => `${level.files.length} files. Flip the switches so every line of each brief holds, with no spare access. Then press <b>Check</b>: fewer checks is better.`,
  mount(host, level, ctx) {
    const modes: Record<string, number> = Object.fromEntries(level.files.map((file) => [file.id, 0]));
    const findings: Record<string, Finding[] | undefined> = {};

    const digit = (mode: number, cls: Cls) => (mode >> ((2 - CLASSES.indexOf(cls)) * 3)) % 8;

    const card = (file: FileSpec): string => {
      const mode = modes[file.id];
      const found = findings[file.id];
      const right = found !== undefined && found.length === 0;
      return `<article class="oc-file ${right ? "right" : found?.length ? "wrong" : ""}">
        <header>
          <code class="oc-ls">${symbolic(mode, file.kind)} <span>${esc(file.owner)} ${esc(file.group)}</span> <b>${esc(file.name)}</b></code>
          <code class="oc-num" aria-label="Mode ${asOctal(mode)}">${asOctal(mode)}</code>
        </header>
        <p class="oc-about">${esc(file.about)}</p>
        <ul class="oc-needs">${file.needs.map((need) => `<li class="${need.can ? "can" : "cannot"}"><span aria-hidden="true">${need.can ? "✓" : "⊘"}</span><span><b>${esc(need.who)}</b> ${need.can ? "must be able to" : "must not be able to"} ${esc(need.task)}.</span></li>`).join("")}</ul>
        <p class="oc-people">${people(file)}</p>
        <div class="oc-grid" role="group" aria-label="Permission bits for ${esc(file.name)}">
          ${CLASSES.map(
            (cls) => `<span class="oc-cls">${CLASS_NAME[cls]} <em>${cls === "u" ? esc(file.owner) : cls === "g" ? esc(file.group) : "everyone else"}</em></span>
            ${RIGHTS.map((right_) => {
              const on = has(mode, cls, right_);
              return `<button class="oc-bit ${on ? "on" : ""}" data-act="bit" data-file="${file.id}" data-bit="${bit(cls, right_)}" data-k="${file.id}-${cls}${right_}" aria-pressed="${on}" aria-label="${CLASS_NAME[cls]} ${RIGHT_WORD[right_]}" ${ctx.isSolved() ? "disabled" : ""}>${on ? right_ : "-"}</button>`;
            }).join("")}
            <span class="oc-digit">${digit(mode, cls)}</span>`,
          ).join("")}
        </div>
        <code class="oc-cmd">chmod ${asOctal(mode)} ${esc(file.name)}</code>
        ${right ? `<p class="oc-lesson"><b>Right.</b> ${esc(file.lesson)}</p>` : ""}
        ${found?.length ? `<ul class="oc-findings">${found.map((finding) => `<li class="${finding.kind}">${esc(finding.text)}</li>`).join("")}</ul>` : ""}
      </article>`;
    };

    const render = () => {
      paint(
        host,
        `<div class="oc">
          <div class="oc-files">${level.files.map(card).join("")}</div>
          <div class="pz-actions"><button class="btn primary" data-act="check" data-k="check" ${ctx.isSolved() ? "disabled" : ""}>Check all ${level.files.length} files</button></div>
        </div>`,
      );
    };

    onAct(host, (act, element) => {
      if (ctx.isSolved()) return;
      if (act === "bit") {
        const id = element.dataset.file!;
        modes[id] ^= Number(element.dataset.bit);
        // A finding describes the mode that was checked; once the mode changes it is out of date.
        if (findings[id]?.length) findings[id] = undefined;
      } else if (act === "check") {
        for (const file of level.files) findings[file.id] = audit(file, modes[file.id]);
        if (solved(level, modes)) {
          render();
          ctx.solve({
            headline: level.files.map((file) => asOctal(target(file))).join(" · "),
            lines: level.files.map((file) => `<code>chmod ${asOctal(target(file))} ${esc(file.name)}</code> ${esc(file.lesson)}`),
          });
          return;
        }
        const wrong = level.files.filter((file) => findings[file.id]!.length).length;
        ctx.miss();
        ctx.note(`<b>${wrong} of ${level.files.length} not right yet.</b> Each note says who is affected and which of the three sets of bits applies to them.`, "bad");
      }
      render();
    });

    render();
    return {
      hint() {
        const next = hint(level, modes);
        if (!next) return;
        ctx.usedHint();
        const shift = (2 - CLASSES.indexOf(next.cls)) * 3;
        modes[next.file.id] = (modes[next.file.id] & ~(7 << shift)) | (next.digit << shift);
        findings[next.file.id] = undefined;
        const letters = RIGHTS.map((right, index) => (next.digit & (4 >> index) ? right : "-")).join("");
        ctx.note(`<b>${esc(next.file.name)}:</b> the ${CLASS_NAME[next.cls]} digit is ${next.digit} (${letters}). Read the brief again and find the lines that make it so.`, "hint");
        render();
      },
    };
  },
};
