// Pure simulation types for "Contain the Breach". Nothing in sim/ or data/ touches the DOM
// or Canvas, so the same code drives live play, the debrief replays and the test suite.

export type NodeId = "internet" | "gateway" | "core" | "office" | "finance" | "backup";
export type Zone = "external" | "dmz" | "internal";

export type FlowId = "supplier" | "clerk" | "outsider" | "kiosk";
export type ServiceId = "invoice" | "ledger" | "admin" | "share";

export type NodeDef = Readonly<{
  id: NodeId;
  label: string;
  short: string;
  role: string;
  zone: Zone;
  gx: number;
  gy: number;
  sprite: string;
}>;

export type Link = {
  id: string;
  a: NodeId;
  b: NodeId;
  status: "up" | "down";
  kind: "primary" | "backup";
  routeId?: string;
  // Plugged straight into the far end's rack: it does not pass a segment gate.
  ungated?: boolean;
};

export type RouteCandidate = Readonly<{
  id: string;
  label: string;
  description: string;
  cost: number;
  links: readonly Readonly<{ a: NodeId; b: NodeId; ungated?: boolean }>[];
}>;

export type FlowDef = Readonly<{
  id: FlowId;
  label: string;
  address: string;
  // Where the traffic starts. External flows start at the Internet and cross the Gateway.
  origin: NodeId;
  dest: NodeId;
  service: ServiceId;
  serviceLabel: string;
  // Ground truth from the organization policy. Never shown to the learner directly.
  permitted: boolean;
  evidence: readonly string[];
}>;

export type RuleAction = "allow" | "deny";
export type Rule = {
  id: string;
  action: RuleAction;
  source: FlowId | "any";
  service: ServiceId | "any";
  note?: string;
};
export type RuleDraft = Omit<Rule, "id" | "note">;

export type BoundaryId = "finance" | "finance-office";
export type BoundaryDef = Readonly<{
  id: BoundaryId;
  label: string;
  description: string;
  inside: readonly NodeId[];
  // Fence outline in grid coordinates (axis-aligned polygon).
  outline: readonly (readonly [number, number])[];
}>;
// Default deny across the boundary: only the listed flows may cross it.
export type Segment = { boundary: BoundaryId; allow: FlowId[] };

export type Assessment = "permitted" | "violates";
export type ActionKind = "inspect" | "rule" | "segment" | "route";

export type RoundDef = Readonly<{
  id: string;
  title: string;
  objective: string;
  situation: string;
  apGrant: number;
  counts: Readonly<Partial<Record<FlowId, number>>>;
  spacing: number;
  actions: readonly ActionKind[];
  // The tool this round introduces; its card is highlighted once the traffic has been inspected.
  focus: ActionKind;
  candidates: readonly RouteCandidate[];
  // A link that is down from the start of the round.
  failLink?: string;
  // Where the board shows the problem before the first wave.
  beacon: Readonly<{ node?: NodeId; link?: string; label: string }>;
  unlockNote?: string;
  checkpoint?: string;
  // Shown in the debrief when the first attempt failed.
  reference: string;
}>;

export type TokenState = "moving" | "blocked" | "delivered" | "failed";

export type Token = {
  id: number;
  flow: FlowId;
  permitted: boolean;
  // Node sequence chosen when the request starts; null when nothing reaches the destination.
  path: NodeId[] | null;
  leg: number;
  progress: number;
  // Highest leg whose segment gate this token has already passed.
  gatePassed: number;
  state: TokenState;
  resolvedTick: number;
  reason?: "rule" | "default" | "segment" | "noroute";
};

export type FlowStats = {
  total: number;
  delivered: number;
  blocked: number;
  failed: number;
  // Where the blocked ones were stopped.
  atGateway: number;
  atSegment: number;
};
export type RoundStats = Record<FlowId, FlowStats>;

export type Phase = "planning" | "running" | "roundEnd" | "complete";

export type Command =
  | Readonly<{ type: "inspect"; flow: FlowId }>
  | Readonly<{ type: "assess"; flow: FlowId; verdict: Assessment }>
  | Readonly<{ type: "addRule"; rule: RuleDraft }>
  | Readonly<{ type: "editRule"; ruleId: string; rule: RuleDraft }>
  | Readonly<{ type: "removeRule"; ruleId: string }>
  | Readonly<{ type: "setSegment"; boundary: BoundaryId; allow: readonly FlowId[] }>
  | Readonly<{ type: "removeSegment" }>
  | Readonly<{ type: "addRoute"; routeId: string }>
  | Readonly<{ type: "removeRoute"; routeId: string }>
  | Readonly<{ type: "launch" }>;

export type ApplyResult = Readonly<{ ok: true; cost: number } | { ok: false; error: string }>;

export type Outcome = "success" | "setback";

export type AttemptRecord = Readonly<{
  round: number;
  attempt: number;
  outcome: Outcome;
  headline: string;
  explanations: readonly string[];
  stats: RoundStats;
  // Planning commands of this attempt, in order (without the launch).
  commands: readonly Command[];
  // JSON of the game state at launch. Stepping a copy of it replays the wave exactly.
  snapshot: string;
}>;

export type Variant = Readonly<{
  outsiderAddress: string;
  adminLabel: string;
  kioskService: "share" | "admin";
}>;

// A quick round is one round of the scenario played on its own (about 90 seconds).
export type QuickPuzzleId = "scope" | "segment" | "recover";

export type GameState = {
  seed: string;
  // Set when this game is a quick round: the single round being played. Null for the full scenario.
  quick: QuickPuzzleId | null;
  variant: Variant;
  round: number;
  attempt: number;
  phase: Phase;
  tick: number;
  ap: number;
  apGranted: number;
  apSpent: number;
  links: Link[];
  rules: Rule[];
  segment: Segment | null;
  builtRoutes: string[];
  inspected: FlowId[];
  assessments: Partial<Record<FlowId, Assessment>>;
  tokens: Token[];
  schedule: { tick: number; flow: FlowId }[];
  spawnIndex: number;
  stats: RoundStats;
  setbacks: number;
  nextId: number;
  // Planning commands since the last launch.
  pending: Command[];
  attempts: AttemptRecord[];
  // JSON of this state as it stood at the last launch.
  launchSnapshot: string;
};

export type ScoreBreakdown = Readonly<{
  service: number;
  security: number;
  efficiency: number;
  total: number;
  legitDelivered: number;
  legitTotal: number;
  prohibitedBlocked: number;
  prohibitedTotal: number;
  apSpent: number;
  idealSpend: number;
}>;
