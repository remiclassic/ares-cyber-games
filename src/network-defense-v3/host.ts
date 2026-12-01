import { ACTIVITY_ID } from "./data/scenario";
import type { Assessment, FlowId, QuickPuzzleId, ScoreBreakdown } from "./sim/types";

// Same proposed contract as v1 (docs/INTEGRATION.md): when embedded in an iframe, post
// `ares:practice:*` messages to the parent; standalone, keep the last result locally and drive
// the mock course screens. NOT yet agreed with the Ares platform team.

export type LearnerStatement = Readonly<{
  at: string;
  verb: "started" | "inspected" | "assessed" | "configured" | "launched" | "answered" | "completed" | "retried";
  object: string;
  result?: Record<string, unknown>;
}>;

export type PracticeResult = Readonly<{
  activityId: string;
  completed: true;
  completedAt: string;
  durationSeconds: number;
  seed: string;
  // v0.3: the full three-round scenario, or one quick round (and which one).
  mode: PlayMode;
  puzzle: QuickPuzzleId | null;
  // Game performance, separate from learning evidence by design.
  score: ScoreBreakdown;
  setbacks: number;
  learningEvidence: Readonly<{
    checkpoints: Record<string, { answer: string; correct: boolean }>;
    // v1 had a final challenge; v0.2 has none, and the field stays for contract compatibility.
    finalChallenge: null;
    // What the learner judged each inspected source to be, and whether policy agrees.
    judgments: Partial<Record<FlowId, { verdict: Assessment; correct: boolean }>>;
  }>;
  decisions: readonly string[];
}>;

export type NavigationTarget = "study" | "mission";
export type PlayMode = "full" | "quick";
export type RunInfo = Readonly<{ mode: PlayMode; puzzle: QuickPuzzleId | null }>;

export interface AresHost {
  started(seed: string, info: RunInfo): void;
  record(statement: Omit<LearnerStatement, "at">): void;
  complete(result: PracticeResult): void;
  navigate(target: NavigationTarget): void;
}

const RESULT_KEY = "ares-nd3:lastResult";

export function createHost(onNavigate: (target: NavigationTarget) => void): AresHost {
  const embedded = window.parent !== window;
  const post = (type: string, payload: unknown) => {
    if (embedded) window.parent.postMessage({ type: `ares:practice:${type}`, activityId: ACTIVITY_ID, payload }, "*");
  };
  const statements: LearnerStatement[] = [];
  return {
    started(seed, info) {
      statements.length = 0;
      post("started", { seed, mode: info.mode, puzzle: info.puzzle });
    },
    record(statement) {
      const full = { ...statement, at: new Date().toISOString() };
      statements.push(full);
      post("statement", full);
    },
    complete(result) {
      post("completed", result);
      try {
        localStorage.setItem(RESULT_KEY, JSON.stringify({ result, statements }));
      } catch {
        // Storage can be unavailable (private mode); completion still posts.
      }
    },
    navigate(target) {
      post("navigate", { target });
      if (!embedded) onNavigate(target);
    },
  };
}

export function readLastResult(): PracticeResult | null {
  try {
    const raw = localStorage.getItem(RESULT_KEY);
    return raw ? (JSON.parse(raw).result as PracticeResult) : null;
  } catch {
    return null;
  }
}
