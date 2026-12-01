import { BOUNDARIES } from "../data/scenario";
import type { FlowDef, Link, NodeId, Rule, RuleDraft, Segment } from "./types";

// Two enforcement points, both deliberately simple for beginners.
//
// Gateway (traffic entering from outside only):
//   1. If any DENY rule matches, the request is denied.
//   2. Otherwise, if any ALLOW rule matches, it is allowed.
//   3. Otherwise it is denied (default deny).
//
// Segment gate (traffic crossing into the segment, from anywhere):
//   a request passes only if it started inside the segment or is on the crossing list.

export type GatewayDecision = Readonly<{ allowed: boolean; ruleId: string | "default" }>;

// Field match only. Whether the Gateway ever sees the flow is a separate question (crossesGateway).
export function ruleMatches(rule: RuleDraft, flow: FlowDef): boolean {
  return (rule.source === "any" || rule.source === flow.id) && (rule.service === "any" || rule.service === flow.service);
}

export function crossesGateway(flow: FlowDef): boolean {
  return flow.origin === "internet";
}

export function evaluateGateway(rules: readonly Rule[], flow: FlowDef): GatewayDecision {
  const deny = rules.find((rule) => rule.action === "deny" && ruleMatches(rule, flow));
  if (deny) return { allowed: false, ruleId: deny.id };
  const allow = rules.find((rule) => rule.action === "allow" && ruleMatches(rule, flow));
  if (allow) return { allowed: true, ruleId: allow.id };
  return { allowed: false, ruleId: "default" };
}

export function insideSegment(segment: Segment, node: NodeId): boolean {
  return BOUNDARIES[segment.boundary].inside.includes(node);
}

// A link has a gate where it enters the segment, unless it was plugged in past the gate.
export function isGated(segment: Segment | null, link: Link, from: NodeId, to: NodeId): boolean {
  return !!segment && !link.ungated && !insideSegment(segment, from) && insideSegment(segment, to);
}

export function passesSegment(segment: Segment, flow: FlowDef): boolean {
  return insideSegment(segment, flow.origin) || segment.allow.includes(flow.id);
}
