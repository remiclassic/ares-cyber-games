import type { Scenario } from "../sim/types";
import { PAYROLL } from "./payroll";
import { QUARTER_END } from "./quarter-end";

export const SCENARIOS: readonly Scenario[] = [PAYROLL, QUARTER_END];

export function scenarioById(id: string): Scenario {
  return SCENARIOS.find((scenario) => scenario.id === id) ?? SCENARIOS[0];
}
