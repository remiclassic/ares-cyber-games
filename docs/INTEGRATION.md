# Ares integration contract (proposal)

**Status:** draft, not agreed with the Ares platform team. Implemented in `src/integration/host.ts`.

The practice is a static bundle (`npm run build` → `dist/`) and can be served under any path (`base: "./"`). The course shell embeds it in an iframe inside the Study Material section.

## Messages from the practice → course shell (`window.parent.postMessage`)

Every message has this shape: `{ type, activityId, payload }`. `activityId` currently has the value `ares-network-defense/keep-finance-online/v0.1`.

| `type` | When | `payload` |
|---|---|---|
| `ares:practice:started` | A run starts (including retries) | `{ seed }` |
| `ares:practice:statement` | Each meaningful learner action | `{ at, verb, object, result }`, where verb ∈ started, inspected, assessed, configured, launched, answered, completed, retried |
| `ares:practice:completed` | Debrief reached | `PracticeResult` (below) |
| `ares:practice:navigate` | Learner picks *Review study material* or *Continue to mission* | `{ target: "study" \| "mission" }` |

```ts
type PracticeResult = {
  activityId: string;
  completed: true;
  completedAt: string;        // ISO time
  durationSeconds: number;
  seed: string;               // reproduces the run with the command log
  score: { service, security, efficiency, total, legitDelivered, legitTotal, prohibitedBlocked, prohibitedTotal };
  setbacks: number;
  learningEvidence: {
    checkpoints: Record<"rule-reason" | "backup-reason", { answer: string; correct: boolean }>;
    finalChallenge: { answer: string; correct: boolean } | null;
  };
  decisions: string[];        // human-readable key decisions
};
```

Completion means the learner reached the debrief. Mastery is **not** derived from the score. The shell decides what to do with `learningEvidence` once SMEs agree on criteria.

## Version 2 practices

The two v2 practices post the same four messages with new activity ids:

| Practice | `activityId` | Differences in the `completed` payload |
|---|---|---|
| Phishing Speed Drill v2 | `ares-phishing-speed-drill/monday-inbox/v0.2`, `ares-phishing-speed-drill/quarter-end-close/v0.2` | Same shape as the v1 drill (`score`, `decisions`). Each decision adds `route` (`trusted`, `reply`, `inMessage` or `null`) and `inspected`; `score` adds `untrustedChecks`, `habits` and `focus`. |
| Network Defense v2 | `ares-network-defense/contain-the-breach/v0.2` | `learningEvidence.checkpoints` uses the keys `gateway-reason` and `segment-purpose`, `learningEvidence.judgments` is new, and `finalChallenge` is always `null`. |
| Network Defense v3 | `ares-network-defense/contain-the-breach/v0.3` | As v2, plus `mode` (`full` or `quick`) and `puzzle` (`scope`, `segment`, `recover` or `null`) on both `started` and `completed`. A quick round is one round on its own: it has no reasoning checkpoints, so `learningEvidence.checkpoints` is empty. |

Standalone, they save the last result under `ares-psd2:lastResult:<scenario>`, `ares-nd2:lastResult` and `ares-nd3:lastResult`.

## Standalone mode

When not embedded, the mock host saves the last result to `localStorage` (`ares-nd:lastResult`) and shows mock course and mission screens.

## Open questions for the platform team

1. Should the course context (module title, objectives, mission connections) come from the shell? (Proposed: an `ares:practice:init` message before start.) Today it is hard-coded in `src/integration/course.ts`.
2. Statement format: keep this lightweight shape, or map to xAPI?
3. `postMessage` target origin: currently `"*"`. It should be pinned to the Ares origin.
4. Are retries reported as separate attempts or folded into one?
