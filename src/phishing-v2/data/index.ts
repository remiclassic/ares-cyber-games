import type { Scenario } from "../sim/types";
import { MONDAY_INBOX } from "./monday-inbox";
import { QUARTER_END } from "./quarter-end";

export const SCENARIOS: readonly Scenario[] = [MONDAY_INBOX, QUARTER_END];

export function scenarioById(id: string): Scenario {
  return SCENARIOS.find((scenario) => scenario.id === id) ?? SCENARIOS[0];
}
