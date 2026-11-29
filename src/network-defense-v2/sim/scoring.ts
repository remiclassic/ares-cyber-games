import { IDEAL_SPEND, buildFlows } from "../data/scenario";
import type { FlowId, GameState, RoundStats, ScoreBreakdown } from "./types";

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
  const slack = Math.max(1, state.apGranted - IDEAL_SPEND);
  const efficiency = Math.max(0, Math.min(1, 1 - Math.max(0, state.apSpent - IDEAL_SPEND) / slack));
  const total = 0.4 * service + 0.4 * security + 0.2 * efficiency;
  return { service, security, efficiency, total, legitDelivered, legitTotal, prohibitedBlocked, prohibitedTotal, apSpent: state.apSpent, idealSpend: IDEAL_SPEND };
}
