import { esc } from "../../ui/dom";
import { onAct, paint, type PuzzleDef } from "../kit";
import { evaluate, generate, hint, labelOf, type Level, type Site } from "./engine";

const ICON = `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="M9 12 24 24 9 36M24 24h15" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="9" cy="12" r="5" fill="currentColor"/><circle cx="9" cy="36" r="5" fill="currentColor"/><circle cx="39" cy="24" r="5" fill="currentColor"/><circle cx="24" cy="24" r="4" fill="#07101f" stroke="currentColor" stroke-width="2.4"/><path d="m28.5 19.5 6 9m0-9-6 9" stroke="#07101f" stroke-width="5" stroke-linecap="round"/><path d="m28.5 19.5 6 9m0-9-6 9" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;

const names = (level: Level, ids: readonly string[]): string => ids.map((id) => labelOf(level.topology, id)).join(" and ");

export const chokepoint: PuzzleDef<Level> = {
  id: "chokepoint",
  title: "Chokepoint",
  tagline: "Cut the attack. Keep the business.",
  blurb: "A flat network, an intruder, and a few blocks to spend. Find the lines every attack route has to cross, without cutting anything the business needs.",
  skill: "Network segmentation",
  tint: "#ff8a65",
  icon: ICON,
  counts: { moves: "Blocks placed" },
  idea: [
    { title: "Attackers walk the lines", body: "On a flat network, anything that can talk to its neighbour can be used to reach it. From one foothold an intruder follows the lines, hop by hop, to whatever matters most." },
    { title: "Block where routes converge", body: "You rarely need to block every line. Look for the few that <em>every</em> route from the entry to the target has to cross. That is the chokepoint, and it is where a firewall rule earns its keep." },
    { title: "A block is also an outage", body: "Each required route still has to connect when you finish. Segmentation that breaks the tills is not a control, it is an incident." },
  ],
  inPractice: "This is how segmentation is designed: list the flows the business needs, list the paths an intruder would take, and put the rules where the second list crosses a line the first does not need.",
  generate,
  brief: (level) =>
    `<b>${esc(level.topology.name)}.</b> An intruder is in at <b class="cp-t entry">${esc(names(level, level.entries))}</b>. Keep them away from <b class="cp-t jewel">${esc(names(level, level.jewels))}</b> with <b>${level.budget} blocks</b>, and keep every required route working. Click a line to block it.`,
  mount(host, level, ctx) {
    const cut = new Set<number>();
    const sites = new Map(level.topology.sites.map((entry) => [entry.id, entry]));

    const shape = (entry: Site, role: "entry" | "jewel" | "plain", reached: boolean): string => {
      const cls = `cp-site ${role} ${reached ? "reached" : ""}`;
      const body =
        role === "jewel"
          ? `<rect x="${entry.x - 2.5}" y="${entry.y - 2.5}" width="5" height="5" rx="0.7" transform="rotate(45 ${entry.x} ${entry.y})"/>`
          : role === "entry"
            ? `<path d="M${entry.x} ${entry.y - 3.7} L${entry.x + 3.7} ${entry.y + 2.7} L${entry.x - 3.7} ${entry.y + 2.7} Z"/>`
            : `<circle cx="${entry.x}" cy="${entry.y}" r="2.7"/>`;
      const mark = role === "entry" ? `<text class="cp-mark" x="${entry.x}" y="${entry.y + 1.8}">!</text>` : role === "jewel" ? `<text class="cp-mark" x="${entry.x}" y="${entry.y + 1.1}">★</text>` : "";
      const above = entry.y > 50;
      return `<g class="${cls}">${reached && role !== "entry" ? `<circle class="cp-halo" cx="${entry.x}" cy="${entry.y}" r="4.6"/>` : ""}${body}${mark}<text class="cp-label" x="${entry.x}" y="${above ? entry.y - 5.4 : entry.y + 7.2}">${esc(entry.label)}</text></g>`;
    };

    const render = () => {
      const verdict = evaluate(level, cut);
      const onRoute = (a: string, b: string) => {
        const route = verdict.route;
        if (!route) return false;
        return route.some((id, index) => index > 0 && ((route[index - 1] === a && id === b) || (route[index - 1] === b && id === a)));
      };
      const links = level.topology.links
        .map(([a, b], index) => {
          const from = sites.get(a)!;
          const to = sites.get(b)!;
          const blocked = cut.has(index);
          const hot = !blocked && verdict.reached.has(a) && verdict.reached.has(b);
          const mx = (from.x + to.x) / 2;
          const my = (from.y + to.y) / 2;
          return `<g class="cp-link ${blocked ? "blocked" : ""} ${hot ? "hot" : ""} ${!blocked && onRoute(a, b) ? "route" : ""}" data-act="toggle" data-link="${index}" data-k="link-${index}" tabindex="${ctx.isSolved() ? -1 : 0}" role="button" aria-pressed="${blocked}" aria-label="${esc(from.label)} to ${esc(to.label)}: ${blocked ? "blocked" : hot ? "open, intruder can use it" : "open"}">
            <line class="hit" x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}"/>
            <line class="wire" x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}"/>
            ${blocked ? `<g class="cp-x"><circle cx="${mx}" cy="${my}" r="2.2"/><path d="M${mx - 1} ${my - 1} l2 2 M${mx + 1} ${my - 1} l-2 2"/></g>` : ""}
          </g>`;
        })
        .join("");
      const nodes = level.topology.sites.map((entry) => shape(entry, level.entries.includes(entry.id) ? "entry" : level.jewels.includes(entry.id) ? "jewel" : "plain", verdict.reached.has(entry.id))).join("");
      const jewels = level.jewels
        .map((id) => {
          const exposed = verdict.exposed.includes(id);
          const via = exposed && verdict.route && verdict.route[verdict.route.length - 1] === id ? ` via ${verdict.route.map((step) => esc(labelOf(level.topology, step))).join(" → ")}` : "";
          return `<li class="${exposed ? "no" : "ok"}"><span aria-hidden="true">${exposed ? "✕" : "✓"}</span><span><b>${esc(labelOf(level.topology, id))}</b> ${exposed ? `is reachable${via}` : "is out of the intruder's reach"}</span></li>`;
        })
        .join("");
      const flows = level.flows
        .map((flow, index) => {
          const broken = verdict.broken.includes(index);
          return `<li class="${broken ? "no" : "ok"}"><span aria-hidden="true">${broken ? "✕" : "✓"}</span><span><b>${esc(flow.label)}</b> <em>${esc(labelOf(level.topology, flow.a))} ↔ ${esc(labelOf(level.topology, flow.b))}</em>${broken ? " is cut off" : ""}</span></li>`;
        })
        .join("");
      paint(
        host,
        `<div class="cp">
          <div class="cp-top">
            <span class="cp-budget ${cut.size > level.budget ? "over" : ""}">Blocks <b>${cut.size}</b> of ${level.budget}</span>
            <span class="cp-key"><i class="entry"></i>entry <i class="jewel"></i>crown jewel <i class="hot"></i>intruder can reach</span>
          </div>
          <svg class="cp-map" viewBox="-9 1 118 64" role="group" aria-label="Network map">${links}${nodes}</svg>
          <div class="cp-lists">
            <div><h4>Keep the intruder out of</h4><ul class="pz-checks">${jewels}</ul></div>
            <div><h4>Keep working</h4><ul class="pz-checks">${flows}</ul></div>
          </div>
        </div>`,
      );
    };

    const finish = () => {
      const verdict = evaluate(level, cut);
      render();
      ctx.solve({
        headline: `${level.budget} blocks, every route to the jewels cut`,
        par: level.budget,
        slack: 1,
        lines: [
          `Blocked: ${[...cut].sort((x, y) => x - y).map((link) => `<b>${esc(level.topology.links[link].map((id) => labelOf(level.topology, id)).join(" — "))}</b>`).join(", ")}.`,
          `From ${esc(names(level, level.entries))} the intruder can still reach ${esc([...verdict.reached].filter((id) => !level.entries.includes(id)).map((id) => labelOf(level.topology, id)).join(", ") || "nothing else")}, and no further.`,
          `Still working: ${level.flows.map((flow) => esc(flow.label.toLowerCase())).join("; ")}.`,
          `No smaller set of blocks does this, and no other set of ${level.budget} does either.`,
        ],
      });
    };

    const toggle = (index: number) => {
      if (ctx.isSolved()) return;
      const [a, b] = level.topology.links[index];
      const line = `${labelOf(level.topology, a)} — ${labelOf(level.topology, b)}`;
      if (cut.has(index)) {
        cut.delete(index);
        ctx.note(`Lifted the block on <b>${esc(line)}</b>.`, "info");
      } else if (cut.size >= level.budget) {
        ctx.note(`All ${level.budget} blocks are in use. Lift one before placing another: the answer is not more blocks, it is better-placed ones.`, "bad");
      } else {
        cut.add(index);
        ctx.move();
        const verdict = evaluate(level, cut);
        if (verdict.solved) {
          finish();
          return;
        }
        if (verdict.broken.length) ctx.note(`Blocking <b>${esc(line)}</b> cuts off a route the business needs: ${esc(level.flows[verdict.broken[0]].label.toLowerCase())}.`, "bad");
        else if (verdict.exposed.length === 0) ctx.note(`The jewels are safe, but that took more than it needed to.`, "info");
        else ctx.note(`Blocked <b>${esc(line)}</b>. The intruder still has a way through: follow the highlighted route.`, "info");
      }
      render();
    };

    onAct(host, (act, element) => {
      if (act === "toggle") toggle(Number(element.dataset.link));
    });
    host.addEventListener("keydown", (event) => {
      const element = (event.target as HTMLElement).closest<HTMLElement>("[data-act='toggle']");
      if (!element || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      toggle(Number(element.dataset.link));
    });

    render();
    return {
      hint() {
        const next = hint(level, cut);
        if (!next) return;
        ctx.usedHint();
        const line = level.topology.links[next.link].map((id) => labelOf(level.topology, id)).join(" — ");
        if (next.kind === "lift") {
          cut.delete(next.link);
          ctx.note(`The block on <b>${esc(line)}</b> is not part of the answer, so it has been lifted. Either a route went round it, or the business needs that line.`, "hint");
        } else {
          cut.add(next.link);
          ctx.note(`One of the lines to block is <b>${esc(line)}</b>. Ask what every remaining route has in common.`, "hint");
          if (evaluate(level, cut).solved) return finish();
        }
        render();
      },
    };
  },
};
