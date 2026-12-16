import { derive, leverVisible } from "../sim/engine";
import type { Incident, PersonId, State } from "../sim/types";

// What the room needs to know, derived from the game state. The system model on the table
// shows only what the player has evidence for; everything else stays a grey ghost.

export type RoomView = {
  interview?: PersonId | null;
  minute: number;
  clockMinutes: number;
  tiles: { name: string; word: string; ok: boolean }[];
  tickets: number;
  people: { id: PersonId; name: string; online: boolean; waiting: boolean }[];
  model: {
    limiter: "unknown" | "shared" | "split";
    step2: "unknown" | "open" | "shut";
    store: number | null;
    exportPath: "unknown" | "on" | "off";
    buffer: "unknown" | "live" | "wrapped" | "lost" | "saved";
    intruder: boolean;
    blocked: boolean;
    signin: number;
    intruderActive: boolean;
    restarts: number;
  };
  levers: { id: string; label: string; blunt: boolean; visible: boolean; on: boolean; armed: boolean; pulls: number }[];
  dawn: boolean;
};

export function roomView(inc: Incident, s: State, armed: string | null): RoomView {
  const w = s.w;
  const d = derive(inc, s);
  const has = (c: string) => !!s.cards[c];
  const real = w.probeReal;
  const waiting = s.prompts.map((p) => inc.prompts.find((x) => x.id === p.id)!.from);
  return {
    minute: s.minute,
    clockMinutes: inc.startClock + s.minute,
    tiles: [
      { name: "REACHABILITY", word: "OK", ok: true },
      { name: "PAGE SPEED", word: "OK", ok: true },
      { name: "SIGN-IN PROBE", word: real ? (d.signin >= 90 ? "PASSING" : "FAILING") : "OK", ok: !real || d.signin >= 90 },
      { name: "QUEUE DEPTH", word: "OK", ok: true },
    ],
    tickets: w.tickets.lockout + w.tickets.late + w.tickets.device + w.tickets.household,
    people: inc.people.map((p) => ({ id: p.id, name: p.name, online: s.online.includes(p.id), waiting: waiting.includes(p.id) })),
    model: {
      limiter: has("E5") || has("E15") ? (w.defectB ? "shared" : "split") : "unknown",
      step2: has("E6") || has("E4") ? (w.defectA ? "open" : "shut") : "unknown",
      store: has("E9") ? w.live : null,
      exportPath: has("E7") || has("E10") ? (w.exportOn ? "on" : "off") : "unknown",
      buffer: has("E8") ? (w.snapshot ? "saved" : w.buffer) : "unknown",
      intruder: has("E6") || has("E13") || has("E15"),
      blocked: w.edgeBlocked,
      signin: d.signin,
      intruderActive: d.accessLive && !w.edgeBlocked && s.minute > w.rangesBlockedUntil,
      restarts: w.restarts,
    },
    levers: inc.levers.map((l) => ({
      id: l.id,
      label: typeof l.label === "function" ? l.label(s) : l.label,
      blunt: l.blunt,
      visible: leverVisible(l, s),
      on: l.toggle ? s.on.includes(l.id) : s.pulls.some((p) => p.id === l.id),
      armed: armed === l.id,
      pulls: s.pulls.filter((p) => p.id === l.id).length,
    })),
    dawn: s.phase !== "desk" && s.ended === "declared",
  };
}

export type RoomApi = {
  update(view: RoomView): void;
  focus(station: string | null, instant?: boolean): void;
  dispose(): void;
};
