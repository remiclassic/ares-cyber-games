import { COSTS, IDEAL_SPEND, buildFlows, buildRounds } from "../data/scenario";
import type { FlowId, GameState, RoundStats, ScoreBreakdown } from "./types";

// The cheapest good plan for the game being played. The full scenario uses the authored
// figure. A quick round is one round with the earlier fixes already in place, so its lean plan
// is: inspect each source that is new this round, then use the one right tool.
export function idealSpend(state: GameState): number {
  if (!state.quick) return IDEAL_SPEND;
  const relay = buildRounds(state.variant)[2].candidates.find((candidate) => candidate.id === "relay")?.cost ?? 0;
  if (state.quick === "scope") return 2 * COSTS.inspect + COSTS.rule;
  if (state.quick === "segment") return 2 * COSTS.inspect + COSTS.segment;
  return relay;
}

// Game performance only. Learning evidence (judgments, checkpoints) is recorded separately and
// never folded into this number.
//
// Every attempt counts, including failed ones: a prohibited request that got through before a
// retry still got through, so replaying a round does not erase it.
export function calculateScore(state: GameState): ScoreBreakdown {
  const flows = buildFlows(state.variant);
  const waves: RoundStats[] = state.attempts.map((attempt) => attempt.stats);
  if (state.phase === "running") waves.push(state.stats);
  let legitTotal = 0;
  let legitDelivered = 0;
  let prohibitedTotal = 0;
  let prohibitedBlocked = 0;
  for (const stats of waves) {
    for (const id of Object.keys(stats) as FlowId[]) {
      // Count resolved requests only, so traffic still in flight isn't scored as a miss.
      const resolved = stats[id].delivered + stats[id].blocked + stats[id].failed;
      if (flows[id].permitted) {
        legitTotal += resolved;
        legitDelivered += stats[id].delivered;
      } else {
        prohibitedTotal += resolved;
        // A request lost for want of a route never reached Finance either.
        prohibitedBlocked += stats[id].blocked + stats[id].failed;
      }
    }
  }
  const service = legitTotal ? legitDelivered / legitTotal : 1;
  const security = prohibitedTotal ? prohibitedBlocked / prohibitedTotal : 1;
  const ideal = idealSpend(state);
  const slack = Math.max(1, state.apGranted - ideal);
  const efficiency = Math.max(0, Math.min(1, 1 - Math.max(0, state.apSpent - ideal) / slack));
  const total = 0.4 * service + 0.4 * security + 0.2 * efficiency;
  return { service, security, efficiency, total, legitDelivered, legitTotal, prohibitedBlocked, prohibitedTotal, apSpent: state.apSpent, idealSpend: ideal };
}
