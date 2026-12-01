import { BOUNDARIES, buildFlows, buildRounds, serviceLabel } from "../data/scenario";
import { crossesGateway, evaluateGateway, insideSegment, ruleMatches } from "./policy";
import type { Command, FlowDef, FlowId, GameState, Outcome, RuleDraft, Variant } from "./types";

// Plain-language explanations, built only from the board and the wave's numbers. Every
// important mistake gets its own sentence that says what happened and why.

const times = (n: number): string => (n === 1 ? "once" : `${n} times`);
const requests = (n: number): string => `${n} request${n === 1 ? "" : "s"}`;

export function describeRule(rule: RuleDraft, variant: Variant): string {
  const flows = buildFlows(variant);
  const source = rule.source === "any" ? "Any source" : flows[rule.source].label;
  const service = rule.service === "any" ? "Any service" : serviceLabel(rule.service, variant);
  return `${rule.action.toUpperCase()} ${source} → ${service}`;
}

export function describeCrossing(flow: FlowDef): string {
  return `${flow.label} → ${flow.serviceLabel}`;
}

export function describeCommand(command: Command, state: Pick<GameState, "variant">): string {
  const flows = buildFlows(state.variant);
  switch (command.type) {
    case "inspect":
      return `Inspected ${flows[command.flow].label}`;
    case "assess":
      return `Judged ${flows[command.flow].label}: ${command.verdict === "permitted" ? "fits policy" : "breaks policy"}`;
    case "addRule":
      return `Added Gateway rule: ${describeRule(command.rule, state.variant)}`;
    case "editRule":
      return `Changed a Gateway rule to: ${describeRule(command.rule, state.variant)}`;
    case "removeRule":
      return command.ruleId === "legacy" ? "Removed the legacy allow-all rule" : "Removed a Gateway rule";
    case "setSegment": {
      const list = command.allow.map((id) => flows[id].label);
      return `Segment around ${BOUNDARIES[command.boundary].label}; may cross: ${list.length ? list.join(", ") : "nothing"}`;
    }
    case "removeSegment":
      return "Removed the segment";
    case "addRoute": {
      const candidate = buildRounds(state.variant)
        .flatMap((round) => round.candidates)
        .find((entry) => entry.id === command.routeId);
      return `Built route: ${candidate?.label ?? command.routeId}`;
    }
    case "removeRoute":
      return "Removed a backup route";
    case "launch":
      return "Launched the wave";
  }
}

export type Explanation = Readonly<{ headline: string; lines: string[] }>;

export function explainAttempt(state: GameState, outcome: Outcome): Explanation {
  const flows = buildFlows(state.variant);
  const def = buildRounds(state.variant)[state.round];
  const stats = state.stats;
  const lines: string[] = [];
  const active = (Object.keys(flows) as FlowId[]).filter((id) => stats[id].total > 0).map((id) => flows[id]);
  const prohibitedIn = active.filter((flow) => !flow.permitted && stats[flow.id].delivered > 0);
  const added = state.rules.filter((rule) => rule.id !== "legacy");
  const legacy = state.rules.some((rule) => rule.id === "legacy");
  const patch = state.links.some((link) => link.ungated && link.status === "up");

  // ----- prohibited traffic that got through
  for (const flow of prohibitedIn) {
    const n = stats[flow.id].delivered;
    if (crossesGateway(flow)) {
      const denies = added.filter((rule) => rule.action === "deny");
      if (denies.length === 0 && added.length > 0 && legacy) {
        lines.push(`The ${flow.label.toLowerCase()} reached Finance's ${flow.serviceLabel} ${times(n)}. An ALLOW rule doesn't stop anything while the legacy allow-all rule is in place: a request only needs one ALLOW to match.`);
      } else if (denies.length > 0) {
        lines.push(`The ${flow.label.toLowerCase()} reached Finance's ${flow.serviceLabel} ${times(n)}. Your DENY rule (${describeRule(denies[0], state.variant)}) doesn't match its requests, so the legacy allow-all rule let them in.`);
      } else {
        lines.push(`The ${flow.label.toLowerCase()} reached Finance's ${flow.serviceLabel} ${times(n)}. The legacy rule allows everything, and policy keeps admin consoles for Finance administrators only.`);
      }
      continue;
    }
    // Internal source.
    const gatewayAttempt = added.find((rule) => rule.action === "deny" && ruleMatches(rule, flow));
    if (state.segment && insideSegment(state.segment, flow.origin)) {
      lines.push(`The ${flow.label.toLowerCase()} reached Finance's ${flow.serviceLabel} ${times(n)}. A segment only controls what crosses its edge. Your boundary has the office floor inside it with Finance, so the kiosk was never checked.`);
    } else if (state.segment && state.segment.allow.includes(flow.id)) {
      lines.push(`The ${flow.label.toLowerCase()} reached Finance's ${flow.serviceLabel} ${times(n)}. It is ticked on the segment's crossing list, so the gate let it through.`);
    } else if (state.segment && patch) {
      lines.push(`The ${flow.label.toLowerCase()} reached Finance's ${flow.serviceLabel} ${times(n)}. The patch cable enters Finance without passing a segment gate, so traffic from the office floor walked around your boundary.`);
    } else {
      lines.push(`The ${flow.label.toLowerCase()} reached Finance's ${flow.serviceLabel} ${times(n)}. Nothing stands between the office floor and Finance: every device inside can reach it.`);
    }
    if (gatewayAttempt) {
      lines.push(`Your Gateway rule (${describeRule(gatewayAttempt, state.variant)}) fits the kiosk on paper, but the kiosk never crosses the Gateway, so the rule never saw its traffic. Gateway rules act only on requests that enter from outside.`);
    }
  }

  // ----- approved traffic that was stopped
  for (const flow of active.filter((entry) => entry.permitted)) {
    const s = stats[flow.id];
    if (s.atGateway > 0) {
      const decision = evaluateGateway(state.rules, flow);
      const rule = state.rules.find((entry) => entry.id === decision.ruleId);
      if (decision.ruleId === "default") {
        lines.push(`${flow.label}'s approved requests were denied at the Gateway ${times(s.atGateway)}. With no ALLOW rule that matches them, they hit the default deny.`);
      } else if (rule && rule.source === "any" && rule.service === "any") {
        lines.push(`DENY Any source → Any service blocked all outside access, including ${flow.label}'s approved requests (${times(s.atGateway)}). Narrow the rule to the access the policy forbids.`);
      } else if (rule) {
        lines.push(`Your rule ${describeRule(rule, state.variant)} also caught ${flow.label}, which the policy approves (${times(s.atGateway)}). Narrow the rule so it matches only the prohibited access.`);
      }
    }
    if (s.atSegment > 0) {
      const everything = state.segment !== null && active.filter((entry) => entry.permitted).every((entry) => !state.segment!.allow.includes(entry.id) && !insideSegment(state.segment!, entry.origin));
      lines.push(
        `${flow.label}'s approved requests were stopped at the segment gate ${times(s.atSegment)}: ${flow.label} is not on the crossing list.${everything ? " Segmenting everything off stops approved work as well as the attack." : ""}`,
      );
    }
    if (s.failed > 0) {
      lines.push(`${requests(s.failed)} from ${flow.label} ${s.failed === 1 ? "was" : "were"} lost: no working route reaches Finance while the Core–Finance link is down.`);
    }
  }
  if (active.every((flow) => stats[flow.id].failed === stats[flow.id].total) && active.length > 0) {
    lines.push("Finance stayed unreachable for the whole wave. A backup route has to carry the traffic until the failed link is repaired.");
  }

  // ----- what went right
  for (const flow of active.filter((entry) => !entry.permitted)) {
    const s = stats[flow.id];
    if (s.atGateway > 0) lines.push(`The ${flow.label.toLowerCase()} was denied at the Gateway ${times(s.atGateway)}.`);
    if (s.atSegment > 0) lines.push(`The ${flow.label.toLowerCase()} was stopped at the segment gate ${times(s.atSegment)}: it is not on the crossing list.`);
  }
  if (outcome === "success") {
    const delivered = active.filter((flow) => flow.permitted).map((flow) => flow.label);
    lines.push(`Every approved request from ${delivered.join(" and ")} was delivered.`);
    if (def.id === "recover") lines.push("The relay route enters Finance at a segment gate, so the same crossing list applied on the new path. Availability came back without opening a way around the boundary.");
  }

  const headline =
    outcome === "success"
      ? def.id === "scope"
        ? "Scoped and stopped"
        : def.id === "segment"
          ? "Breach contained"
          : "Finance is back, boundary intact"
      : prohibitedIn.length > 0
        ? "Prohibited access reached Finance"
        : "Approved work was stopped";
  return { headline, lines };
}
