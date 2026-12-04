import { esc } from "../../ui/dom";
import { onAct, paint, type PuzzleDef } from "../kit";
import { SIZES, UNIT, canPlace, checkSize, describe, generate, needSize, prefixOf, slots, solve, status, usable, type Block, type Level, type Team } from "./engine";

const ICON = `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="4" y="8" width="40" height="12" rx="3" stroke="currentColor" stroke-width="2.4"/><path d="M24 8v12M34 8v12" stroke="currentColor" stroke-width="2.4"/><rect x="4" y="28" width="19" height="12" rx="3" fill="currentColor"/><rect x="26" y="28" width="8" height="12" rx="2.5" fill="currentColor" opacity=".65"/><rect x="37" y="28" width="7" height="12" rx="2.5" fill="currentColor" opacity=".35"/></svg>`;

const ROW = 64; // addresses per ruler row
const HUES = [196, 268, 36, 150, 330, 210, 90];

type Cell = Readonly<{ kind: "used" | "team" | "slot" | "free"; key: string; label: string; hue?: number; start?: number; teamId?: string }>;

export const carve: PuzzleDef<Level> = {
  id: "carve",
  title: "Carve",
  tagline: "One block. Every team. No waste.",
  blurb: "Split a /24 into subnets: size each one to the team that needs it, start it on its own boundary, and keep room to grow.",
  skill: "Subnetting (VLSM)",
  tint: "#b48cff",
  icon: ICON,
  counts: { moves: "Placed", misses: "Wrong sizes" },
  idea: [
    { title: "Sizes are powers of two", body: "A /27 has 32 addresses, a /26 has 64. Two addresses in every subnet are never hosts: the first names the network and the last is broadcast. So a /27 holds 30." },
    { title: "A subnet starts on its own boundary", body: "A block of 32 can only start at .0, .32, .64 and so on: a multiple of its own size. That is what lets one mask describe it." },
    { title: "Largest first", body: "Big blocks need big gaps. Drop a small subnet in the middle of a big gap and the big one may have nowhere left to go." },
  ],
  inPractice: "Every network plan is this puzzle: VLANs for staff, guests, cameras and links, cut from one allocation. Right-sized subnets also make firewall rules and logs easier to read, because a subnet then means one kind of device.",
  generate,
  brief: (level) =>
    `You have <b>${esc(level.base)}.0/24</b>: 256 addresses. Give every team the <b>smallest subnet that holds it</b>${level.used.length ? ", working around what is already in use" : ""}${level.reserve ? `, and leave a free <b>/${prefixOf(level.reserve)}</b> (${level.reserve} addresses) for growth` : ""}.`,
  mount(host, level, ctx) {
    const placement: Record<string, Block> = {};
    const sized: Record<string, number> = {};
    let selected: string | null = null;
    const hueOf = (team: Team) => HUES[level.teams.indexOf(team) % HUES.length];
    const team = (id: string) => level.teams.find((entry) => entry.id === id)!;

    const cells = (): Cell[] => {
      const out: Cell[] = [];
      const size = selected && sized[selected] && !placement[selected] ? sized[selected] : 0;
      const open = size ? slots(level, placement, size) : [];
      for (let address = 0; address < 256; address += UNIT) {
        const used = level.used.find((block) => address >= block.start && address < block.start + block.size);
        const owner = level.teams.find((entry) => placement[entry.id] && address >= placement[entry.id].start && address < placement[entry.id].start + placement[entry.id].size);
        if (used) out.push({ kind: "used", key: `u${used.start}`, label: `In use: ${used.label}` });
        else if (owner) out.push({ kind: "team", key: `t${owner.id}`, label: owner.name, hue: hueOf(owner), teamId: owner.id });
        else {
          const slot = open.find((entry) => entry.free && address >= entry.start && address < entry.start + size);
          out.push(slot ? { kind: "slot", key: `s${slot.start}`, label: `.${slot.start}`, start: slot.start } : { kind: "free", key: "f", label: "" });
        }
      }
      return out;
    };

    const ruler = (): string => {
      const all = cells();
      const perRow = ROW / UNIT;
      let html = "";
      for (let row = 0; row < 4; row += 1) {
        html += `<div class="cv-rowlab">.${row * ROW}</div><div class="cv-row">`;
        for (let col = 0; col < perRow; ) {
          const cell = all[row * perRow + col];
          let span = 1;
          while (col + span < perRow && all[row * perRow + col + span].key === cell.key && cell.kind !== "free") span += 1;
          const first = row * perRow + col === all.findIndex((entry) => entry.key === cell.key);
          const style = `grid-column: span ${span};${cell.hue !== undefined ? ` --hue: ${cell.hue};` : ""}`;
          if (cell.kind === "slot") html += `<button class="cv-seg slot" style="${style}" data-act="place" data-start="${cell.start}" data-k="slot-${cell.start}-${row}" aria-label="Start at .${cell.start}">${first ? esc(cell.label) : "…"}</button>`;
          else if (cell.kind === "team") html += `<button class="cv-seg team" style="${style}" data-act="lift" data-team="${cell.teamId}" data-k="seg-${cell.teamId}-${row}" ${ctx.isSolved() ? "disabled" : ""} title="${esc(cell.label)}: click to lift"><span>${first ? esc(cell.label) : "…"}</span></button>`;
          else if (cell.kind === "used") html += `<div class="cv-seg used" style="${style}" title="${esc(cell.label)}"><span>${first ? esc(cell.label) : ""}</span></div>`;
          else html += `<div class="cv-seg free" style="${style}"></div>`;
          col += span;
        }
        html += `</div>`;
      }
      return html;
    };

    const render = () => {
      const state = status(level, placement);
      const chosen = selected ? team(selected) : null;
      const choosing = chosen && !sized[chosen.id];
      const placing = chosen && sized[chosen.id] && !placement[chosen.id];
      const noGap = (entry: Team) => sized[entry.id] && !placement[entry.id] && !slots(level, placement, sized[entry.id]).some((slot) => slot.free);
      paint(
        host,
        `<div class="cv">
          <div class="cv-teams" role="group" aria-label="Teams">
            ${level.teams
              .map((entry) => {
                const block = placement[entry.id];
                const where = block ? describe(level.base, block).network : sized[entry.id] ? `/${prefixOf(sized[entry.id])}, not placed` : "size not chosen";
                return `<button class="cv-team ${selected === entry.id ? "on" : ""} ${block ? "placed" : ""} ${noGap(entry) ? "stuck" : ""}" style="--hue: ${hueOf(entry)}" data-act="select" data-team="${entry.id}" data-k="team-${entry.id}" aria-pressed="${selected === entry.id}" ${ctx.isSolved() ? "disabled" : ""}>
                  <i></i><b>${esc(entry.name)}</b><span>${entry.hosts} hosts</span><em>${esc(where)}${noGap(entry) ? " · no gap left" : ""}</em>
                </button>`;
              })
              .join("")}
          </div>
          ${
            choosing
              ? `<div class="cv-sizes" role="group" aria-label="Subnet size for ${esc(chosen.name)}">
                  <span class="pz-label">Smallest subnet for ${chosen.hosts} hosts?</span>
                  ${SIZES.map((size) => `<button class="btn" data-act="size" data-size="${size}" data-k="size-${size}">/${prefixOf(size)}<small>${size} addresses</small></button>`).join("")}
                </div>`
              : placing
                ? `<p class="cv-prompt"><b>${esc(chosen.name)}</b> take a /${prefixOf(sized[chosen.id])}: ${sized[chosen.id]} addresses, ${usable(sized[chosen.id])} usable. It can start on any multiple of ${sized[chosen.id]}. Pick a free start on the ruler.</p>`
                : `<p class="cv-prompt">${state.placed === 0 ? "Pick a team to start with. The order you place them in matters." : "Pick the next team, or click a placed subnet to lift it."}</p>`
          }
          <div class="cv-ruler" aria-label="Address ruler, ${esc(level.base)}.0 to ${esc(level.base)}.255">${ruler()}</div>
          <div class="cv-status">
            <span>Placed <b>${state.placed}/${state.total}</b></span>
            <span>Largest free block <b>${state.largestFree ? `/${prefixOf(state.largestFree)}` : "none"}</b></span>
            ${level.reserve ? `<span class="${state.reserveOk ? "ok" : "no"}">Growth block /${prefixOf(level.reserve)} <b>${state.reserveOk ? "still free ✓" : "gone ✕"}</b></span>` : ""}
          </div>
        </div>`,
      );
    };

    const finish = () => {
      const rows = [...level.teams]
        .sort((a, b) => placement[a.id].start - placement[b.id].start)
        .map((entry) => {
          const info = describe(level.base, placement[entry.id]);
          return `<b>${esc(entry.name)}</b> (${entry.hosts} hosts): <code>${info.network}</code>, mask ${info.mask}, hosts ${info.first} to ${info.last}, broadcast ${info.broadcast}`;
        });
      ctx.solve({ headline: `${level.teams.length} subnets, each the smallest that fits`, lines: [...rows, level.reserve ? `A /${prefixOf(level.reserve)} is still free for the next team that turns up.` : "Nothing overlaps, and every subnet starts on a multiple of its own size."] });
    };

    onAct(host, (act, element) => {
      if (ctx.isSolved()) return;
      if (act === "select") {
        selected = selected === element.dataset.team ? null : element.dataset.team!;
      } else if (act === "size" && selected) {
        const entry = team(selected);
        const size = Number(element.dataset.size);
        const result = checkSize(entry, size);
        if (result.ok) {
          sized[entry.id] = size;
          ctx.note(`<b>/${prefixOf(size)} is right</b> for ${entry.hosts} hosts: ${size} addresses, ${usable(size)} usable. Now give it a place to start.`, "good");
        } else {
          ctx.miss();
          ctx.note(`<b>Not /${prefixOf(size)}.</b> ${esc(result.why)}`, "bad");
        }
      } else if (act === "place" && selected) {
        const block = { start: Number(element.dataset.start), size: sized[selected] };
        const result = canPlace(level, placement, selected, block);
        if (!result.ok) ctx.note(esc(result.why), "bad");
        else {
          placement[selected] = block;
          ctx.move();
          const info = describe(level.base, block);
          ctx.note(`<b>${esc(team(selected).name)}</b> are at <code>${info.network}</code>: hosts ${info.first} to ${info.last}, broadcast ${info.broadcast}.`, "info");
          selected = null;
          if (status(level, placement).solved) {
            render();
            finish();
            return;
          }
          const state = status(level, placement);
          if (!state.reserveOk) ctx.note(`That uses up the last free /${prefixOf(level.reserve)}, and the plan must keep one for growth. Lift a subnet and place it somewhere it fills a smaller gap.`, "bad");
        }
      } else if (act === "lift") {
        const id = element.dataset.team!;
        delete placement[id];
        selected = id;
        ctx.note(`Lifted <b>${esc(team(id).name)}</b>. Pick a new start for it.`, "info");
      }
      render();
    });

    render();
    return {
      hint() {
        ctx.usedHint();
        if (selected && !sized[selected]) {
          const entry = team(selected);
          sized[entry.id] = needSize(entry.hosts);
          ctx.note(`<b>${esc(entry.name)}</b> need a /${prefixOf(sized[entry.id])}: ${entry.hosts} hosts plus the network and broadcast addresses is ${entry.hosts + 2}, and ${sized[entry.id]} is the first power of two that covers it.`, "hint");
        } else if (!solve(level, placement)) {
          // What is down cannot be finished: find a subnet whose removal makes it possible again.
          const culprit = Object.keys(placement).find((id) => solve(level, Object.fromEntries(Object.entries(placement).filter(([key]) => key !== id)))) ?? Object.keys(placement)[0];
          delete placement[culprit];
          selected = culprit;
          ctx.note(`From here it could not be finished, so <b>${esc(team(culprit).name)}</b> have been lifted. They were sitting in a gap a bigger block needed.`, "hint");
        } else {
          const next = [...level.teams].filter((entry) => !placement[entry.id]).sort((a, b) => b.hosts - a.hosts)[0];
          sized[next.id] = needSize(next.hosts);
          selected = next.id;
          ctx.note(`Place the largest team still waiting: <b>${esc(next.name)}</b>, a /${prefixOf(sized[next.id])}. Big blocks first, while the big gaps are still there.`, "hint");
        }
        render();
      },
    };
  },
};
