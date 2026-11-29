// Types for Phishing Speed Drill v2. The message and cue shapes follow v1's; v2 adds the
// channel a message arrived on, the "how will you verify?" choice, and the real organization
// and official domains a scenario is set in.

export type Verdict = "report" | "safe" | "verify";

// What the message really is. "verify" messages cannot be settled from the inbox alone;
// `outcome` says what a check through a trusted channel turns up.
export type Category = "phish" | "legit" | "verify";

export type Channel = "email" | "sms" | "chat";

export type CueKind = "sender" | "replyTo" | "link" | "attachment" | "request" | "tone" | "context";
export type CueStrength = "strong" | "weak";
export type CueFlag = "suspicious" | "matches" | "policy" | "weak";

export type Cue = Readonly<{
  id: string;
  kind: CueKind;
  label: string;
  // Neutral facts shown when the learner inspects the cue (never a verdict).
  facts: readonly string[];
  strength: CueStrength;
  // Shown after the decision.
  flag: CueFlag;
  why: string;
  // The exact characters to mark in the facts after the decision (for example the swapped
  // letters in a look-alike domain).
  highlight?: string;
}>;

export type BodyBlock =
  | Readonly<{ type: "p"; text: string }>
  | Readonly<{ type: "button"; text: string; cue: string }>
  | Readonly<{ type: "link"; lead: string; text: string; cue: string }>
  | Readonly<{ type: "attachment"; name: string; meta: string; cue: string }>
  | Readonly<{ type: "sign"; lines: readonly string[] }>;

// How a learner can check a message. "trusted" is a channel the organization already holds
// (a number on file, the staff directory, the intranet). The other two reach whoever sent
// the message, so they prove nothing.
export type VerifyRoute = "trusted" | "reply" | "inMessage";

export type VerifyOptions = Readonly<{
  // Button labels, written for this message.
  trusted: string;
  reply: string;
  inMessage: string;
  // What the learner hears back on an untrusted route (optional; a default is used otherwise).
  untrustedReply?: string;
}>;

export type Message = Readonly<{
  id: string;
  batch: 1 | 2 | 3;
  guided?: boolean;
  channel: Channel;
  category: Category;
  // For "verify" messages: what the independent check reveals.
  outcome?: "malicious" | "legitimate";
  fromName: string;
  // Email address, phone number or chat handle, as the channel shows it.
  fromAddress: string;
  replyTo?: string;
  initials: string;
  time: string;
  subject: string;
  preview: string;
  external: boolean;
  brand: Readonly<{ name: string; tag: string }>;
  body: readonly BodyBlock[];
  cues: readonly Cue[];
  // Feedback keyed by the response the learner chose ("verify" = checked on a trusted channel).
  feedback: Readonly<Record<Verdict, string>>;
  headline: string;
  verify: VerifyOptions;
  // True when the tone of the message points the wrong way (urgent but real, calm but fake).
  toneTrap?: boolean;
}>;

export type Scenario = Readonly<{
  id: string;
  title: string;
  kicker: string;
  blurb: string;
  inbox: string;
  // The learner's employer, as shown in the interface ("What Circadence has on file").
  org: string;
  // The workplace chat tool the "chat" channel stands for.
  chatName: string;
  channels: readonly Channel[];
  brief: string;
  reference: readonly Readonly<{ title: string; items: readonly string[] }>[];
  // Registrable domains (the last two labels) that really belong to the organizations in this
  // scenario. A sender marked "matches" must be on this list and one marked "suspicious" must
  // not be; the tests check both, so a look-alike can never be authored as genuine.
  officialDomains: readonly string[];
  messages: readonly Message[];
}>;

export type Quality = "correct" | "partial" | "wrong";

export type Decision = Readonly<{
  messageId: string;
  response: Verdict;
  // Set only when the response is "verify".
  route: VerifyRoute | null;
  best: Verdict;
  quality: Quality;
  evidence: readonly string[];
  // Every cue opened before deciding (evidence included).
  inspected: readonly string[];
  strongPicked: readonly string[];
  weakPicked: readonly string[];
  missedCues: readonly string[];
  seconds: number;
  points: Readonly<{ accuracy: number; evidence: number; streak: number; speed: number; total: number }>;
  streakAfter: number;
}>;

export type Rating = "guardian" | "analyst" | "trainee" | "novice";

export type HabitId = "address" | "destination" | "channel" | "tone";

export type Habit = Readonly<{
  id: HabitId;
  hits: number;
  chances: number;
  // hits / chances, or 1 when the run offered no chance to show the habit.
  ratio: number;
}>;

export type Summary = Readonly<{
  total: number;
  parScore: number;
  ratio: number;
  rating: Rating;
  correct: number;
  partial: number;
  wrong: number;
  accuracyPoints: number;
  evidencePoints: number;
  streakPoints: number;
  speedPoints: number;
  bestStreak: number;
  falseAlarms: number;
  missedPhish: number;
  skippedVerification: number;
  untrustedChecks: number;
  habits: readonly Habit[];
  // The habit with the most room to improve, or null after a clean run.
  focus: HabitId | null;
}>;
