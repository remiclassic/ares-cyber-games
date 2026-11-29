import type { Decision, Summary } from "./sim/types";

// Same proposed contract as the other practices (docs/INTEGRATION.md): post to the parent when
// embedded, keep the last result locally when standalone. v2 has one activity id per scenario.

export function activityId(scenarioId: string): string {
  return `ares-phishing-speed-drill/${scenarioId}/v0.2`;
}

const resultKey = (scenarioId: string): string => `ares-psd2:lastResult:${scenarioId}`;

export type DrillStatement = Readonly<{
  at: string;
  verb: "started" | "inspected" | "selected" | "answered" | "completed" | "retried";
  object: string;
  result?: Record<string, unknown>;
}>;

export type DrillResult = Readonly<{
  activityId: string;
  completed: true;
  completedAt: string;
  durationSeconds: number;
  seed: string;
  // Game performance, including the habit summary.
  score: Summary;
  // Learning evidence: what was chosen, how it was verified and which cues supported it.
  decisions: readonly Decision[];
}>;

export interface DrillHost {
  started(seed: string): void;
  record(statement: Omit<DrillStatement, "at">): void;
  complete(result: DrillResult): void;
}

export function createDrillHost(scenarioId: string): DrillHost {
  const id = activityId(scenarioId);
  const embedded = window.parent !== window;
  const post = (type: string, payload: unknown) => {
    if (embedded) window.parent.postMessage({ type: `ares:practice:${type}`, activityId: id, payload }, "*");
  };
  return {
    started(seed) {
      post("started", { seed });
    },
    record(statement) {
      post("statement", { ...statement, at: new Date().toISOString() });
    },
    complete(result) {
      post("completed", result);
      try {
        localStorage.setItem(resultKey(scenarioId), JSON.stringify(result));
      } catch {
        // Storage can be unavailable (private mode); completion still posts.
      }
    },
  };
}

export function readLastResult(scenarioId: string): DrillResult | null {
  try {
    const raw = localStorage.getItem(resultKey(scenarioId));
    return raw ? (JSON.parse(raw) as DrillResult) : null;
  } catch {
    return null;
  }
}
